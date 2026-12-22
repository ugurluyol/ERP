-- Idempotent migration for existing production PostgreSQL servers adding Servis 10 (10-webpage)
-- Run on EC2:
--   docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T postgres \
--     psql -U uyol -d postgres < deploy/migrations/2026-12-21_webpage_service.sql

SELECT 'CREATE DATABASE uyol_webpage OWNER uyol'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'uyol_webpage')\gexec
