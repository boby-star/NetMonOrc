-- Run once in the dedicated demo database, never in NetMonOrc's database.
BEGIN;
CREATE TABLE users (
    username text PRIMARY KEY,
    password_marker text NOT NULL
);
INSERT INTO users VALUES ('admin', 'baseline');
-- The web application can read the signal but cannot change it.
CREATE ROLE demo_reader LOGIN;
GRANT CONNECT ON DATABASE demo TO demo_reader;
GRANT USAGE ON SCHEMA public TO demo_reader;
GRANT SELECT ON users TO demo_reader;
COMMIT;
