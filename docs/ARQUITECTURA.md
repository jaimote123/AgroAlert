# AgroAlert · Arquitectura y rutas de la API (F1)

## MVC

```mermaid
flowchart LR
  subgraph Vista["VISTA · React + TypeScript + Bootstrap"]
    P[Pantallas<br/>src/paginas] --> C[Cliente de la API<br/>src/api/cliente.ts]
  end
  subgraph Controlador["CONTROLADOR · Python (FastAPI)"]
    R[Rutas y permisos<br/>app/controladores] --> S[Reglas y cálculo<br/>app/servicios]
  end
  subgraph Modelo["MODELO"]
    M[Tablas<br/>app/modelos/tablas.py] --> BD[(MySQL<br/>agroalert)]
  end
  C -- "JSON por HTTP<br/>Authorization: Bearer token" --> R
  S --> M
```

Regla: ninguna vista habla con la base de datos. Todo pasa por la API en JSON.
Los errores siempre vuelven así: `{"detail": "mensaje", "campos": {"campo": "qué está mal"}}`.

## Ciclo de una simulación

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: registrar (F9)
  PENDIENTE --> CALCULADA: calcular (F10)
  CALCULADA --> EN_CURSO: iniciar
  EN_CURSO --> PAUSADA: pausar
  PAUSADA --> EN_CURSO: reanudar
  EN_CURSO --> TERMINADA: llega a la duración calculada
  EN_CURSO --> AGUA_AGOTADA: se vacía el tanque
  CALCULADA --> DETENIDA: detener
  EN_CURSO --> DETENIDA: detener
  PAUSADA --> DETENIDA: detener
```

## Rutas de la API

Todas empiezan por `/api` y, salvo registro, ingreso, recuperación de contraseña y salud, piden sesión.
La documentación interactiva con los campos de cada una está en `http://localhost:8000/docs`.

| Método | Ruta |
|---|---|
| POST | `/api/auth/registro` |
| POST | `/api/auth/ingreso` |
| GET | `/api/auth/yo` |
| POST | `/api/auth/cambiar-clave` |
| POST | `/api/auth/olvide-clave` |
| POST | `/api/auth/restablecer` |
| GET | `/api/usuarios` |
| PATCH | `/api/usuarios/{usuario_id}` |
| GET | `/api/permisos` |
| GET POST | `/api/roles` |
| PUT DELETE | `/api/roles/{rol_id}` |
| GET | `/api/parametros` |
| PUT | `/api/parametros/{clave}` |
| GET | `/api/bitacora` |
| GET | `/api/tipos-suelo` |
| GET | `/api/sensores` |
| GET POST | `/api/cultivos` |
| PUT DELETE | `/api/cultivos/{id_}` |
| GET POST | `/api/climas` |
| PUT DELETE | `/api/climas/{id_}` |
| GET POST | `/api/sistemas-riego` |
| PUT DELETE | `/api/sistemas-riego/{id_}` |
| GET POST | `/api/microcontroladores` |
| PUT DELETE | `/api/microcontroladores/{id_}` |
| GET POST | `/api/parcelas` |
| GET PUT DELETE | `/api/parcelas/{id_}` |
| POST | `/api/parcelas/{id_}/tanque` |
| POST | `/api/parcelas/{id_}/sectores` |
| PUT DELETE | `/api/sectores/{id_}` |
| POST | `/api/calculo/previsualizar` |
| POST | `/api/calculo/comparar` |
| GET POST | `/api/simulaciones` |
| GET DELETE | `/api/simulaciones/{id_}` |
| POST | `/api/simulaciones/{id_}/calcular` |
| POST | `/api/simulaciones/{id_}/iniciar` |
| POST | `/api/simulaciones/{id_}/pausar` |
| POST | `/api/simulaciones/{id_}/avance` |
| POST | `/api/simulaciones/{id_}/detener` |
| POST | `/api/simulaciones/{id_}/repetir` |
| GET | `/api/simulaciones/{id_}/series` |
| GET | `/api/alertas` |
| GET | `/api/alertas/resumen` |
| POST | `/api/alertas/leer-todas` |
| POST | `/api/alertas/{id_}/leer` |
| POST | `/api/simulaciones/{id_}/informe` |
| GET | `/api/informes` |
| GET | `/api/tablero` |
| GET | `/api/salud` |
