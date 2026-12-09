# =============================================================================
#  AgroAlert - Una sola imagen con la página y la API (Railway u otro servidor)
# -----------------------------------------------------------------------------
#  1) Compila el frontend (React) con Node.
#  2) Instala el backend (Python) y le pone al lado la página compilada: el
#     backend la entrega (ver el final de backend/app/main.py), así todo queda
#     en un solo link.
#  Variables que pide: BD_URL, JWT_SECRETO, FRONTEND_URL (ver README).
#  Railway pone la variable PORT; en local sale por el 8000.
# =============================================================================

# ---- 1) Frontend ------------------------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /srv/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2) Backend + página ----------------------------------------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
# agroalert.sql: con él se crea la base la primera vez (si está vacía)
COPY basedatos/ /srv/basedatos/
COPY --from=frontend /srv/frontend/dist /srv/frontend/dist
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
