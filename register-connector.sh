#!/bin/bash
set -e

echo "Waiting for Debezium Connect to be ready..."
until curl -s -f http://localhost:8084/connectors > /dev/null; do
  sleep 2
  echo -n "."
done
echo ""
echo "Debezium Connect is ready!"

echo "Registering Postgres Orders CDC Connector..."
curl -i -X POST -H "Accept:application/json" -H "Content-Type:application/json" \
  http://localhost:8084/connectors/ \
  -d '{
    "name": "postgres-orders-connector",
    "config": {
      "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
      "tasks.max": "1",
      "plugin.name": "pgoutput",
      "database.hostname": "postgres",
      "database.port": "5432",
      "database.user": "postgres",
      "database.password": "password",
      "database.dbname": "orders_db",
      "topic.prefix": "cdc",
      "table.include.list": "public.orders"
    }
  }'
echo ""
echo "Connector registered successfully!"
