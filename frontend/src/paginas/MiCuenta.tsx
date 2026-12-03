/* AgroAlert - Mi cuenta: datos del usuario y cambio de contraseña (F26) */
import { useState, type FormEvent } from 'react'
import { api } from '../api/cliente'
import { fecha } from '../api/formato'
import { Aviso, Campo, Letrero, Panel, useErrores } from '../componentes/comunes'
import { useSesion } from '../contexto/Sesion'

export function MiCuenta() {
  const { usuario } = useSesion()
  const [f, setF] = useState({ clave_actual: '', clave_nueva: '', repetir: '' })
  const [ok, setOk] = useState('')
  const err = useErrores()
  const distintas = f.repetir !== '' && f.clave_nueva !== f.repetir

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    setOk('')
    if (distintas) return
    try {
      const r = await api.post<{ mensaje: string }>('/api/auth/cambiar-clave', { clave_actual: f.clave_actual, clave_nueva: f.clave_nueva })
      setOk(r.mensaje)
      setF({ clave_actual: '', clave_nueva: '', repetir: '' })
    } catch (ex) { err.mostrar(ex) }
  }

  return (
    <>
      <Letrero icono="usuario">Mi cuenta</Letrero>
      <div className="row g-3">
        <div className="col-md-5">
          <Panel titulo="Mis datos" icono="usuario" className="h-100 mb-0">
            <p className="mb-1"><strong>{usuario?.nombre}</strong></p>
            <p className="mb-1">{usuario?.correo}</p>
            <p className="mb-1">Rol: {usuario?.rol.nombre}</p>
            <p className="small text-crema-suave mb-0">Cuenta creada el {fecha(usuario?.creado_en, false)}</p>
          </Panel>
        </div>
        <div className="col-md-7">
          <Panel titulo="Cambiar contraseña" icono="candado" className="h-100 mb-0">
            <form onSubmit={guardar} noValidate>
              <Aviso tipo="ok">{ok}</Aviso>
              <Aviso>{err.general}</Aviso>
              <Campo id="actual" etiqueta="Contraseña actual" error={err.campos.clave_actual}>
                <input id="actual" type="password" className="form-control" value={f.clave_actual} onChange={(e) => setF({ ...f, clave_actual: e.target.value })} autoComplete="current-password" />
              </Campo>
              <Campo id="nueva" etiqueta="Contraseña nueva" error={err.campos.clave_nueva} ayuda="Mínimo 8 caracteres.">
                <input id="nueva" type="password" className="form-control" value={f.clave_nueva} onChange={(e) => setF({ ...f, clave_nueva: e.target.value })} autoComplete="new-password" />
              </Campo>
              <Campo id="repetir" etiqueta="Repita la contraseña nueva" error={distintas ? 'Las contraseñas no son iguales.' : undefined}>
                <input id="repetir" type="password" className={`form-control ${distintas ? 'is-invalid' : ''}`} value={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.value })} autoComplete="new-password" />
              </Campo>
              <button className="btn btn-primary" disabled={distintas}>Guardar contraseña</button>
            </form>
          </Panel>
        </div>
      </div>
    </>
  )
}
