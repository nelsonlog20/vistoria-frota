#!/bin/sh
# Roda uma vez, quando o volume do PostgreSQL de desenvolvimento é criado (docker-compose.dev.yml).
# Reproduz o que o Portal LOG20 faz para cada solução (marketplace/banco.py):
# usuário comum, dono do próprio banco, e nenhuma outra conta conectando nele.
# Sem senha: o PostgreSQL de desenvolvimento usa autenticação trust (só nesta máquina).
set -e
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres <<'SQL'
CREATE ROLE app_vistoria_frota LOGIN;
CREATE DATABASE vistoria_frota OWNER app_vistoria_frota ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE vistoria_frota FROM PUBLIC;
SQL
echo "Banco vistoria_frota e usuário app_vistoria_frota (sem superusuário) criados."
