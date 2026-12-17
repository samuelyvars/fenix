// Writes that go together, in one transaction (SqlDriver.batch in packages/core/src/db/driver.ts).
// The SQL plugin runs each statement on any connection of its pool, so BEGIN and COMMIT sent from the
// web view could land on different ones: the transaction is opened here, on one connection of that pool.

use serde::Deserialize;
use serde_json::Value;
use tauri_plugin_sql::{DbInstances, DbPool};

#[derive(Deserialize)]
pub struct Statement {
    sql: String,
    params: Vec<Value>,
}

/// Runs `statements` on the database loaded as `db` (e.g. "sqlite:fenix.db"): all of them, or none.
#[tauri::command]
pub async fn db_batch(instances: tauri::State<'_, DbInstances>, db: String, statements: Vec<Statement>) -> Result<(), String> {
    let pools = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = pools.get(&db) else {
        return Err(format!("Database {db} is not open."));
    };
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    for s in statements {
        let mut query = sqlx::query(sqlx::AssertSqlSafe(s.sql));
        for value in s.params {
            query = match value {
                Value::Null => query.bind(None::<String>),
                Value::Bool(b) => query.bind(b),
                Value::String(text) => query.bind(text),
                Value::Number(n) => match n.as_i64() {
                    Some(i) => query.bind(i),
                    None => query.bind(n.as_f64().unwrap_or_default()),
                },
                other => query.bind(other),
            };
        }
        // Dropping `tx` on an error rolls it back.
        query.execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())
}
