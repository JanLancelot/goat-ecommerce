#!/bin/sh
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    CREATE DATABASE users_db;
    CREATE DATABASE orders_db;
    CREATE DATABASE payments_db;
    CREATE DATABASE authentications_db;
    CREATE DATABASE catalog_db;
    CREATE DATABASE temporal_db;
    CREATE DATABASE temporal_visibility_db;
    CREATE DATABASE keycloak_db;
EOSQL
