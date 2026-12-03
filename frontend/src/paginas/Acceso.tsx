/*
  AgroAlert - Pantallas sin sesión: ingresar, registrarse, olvidé mi
  contraseña y restablecerla (F4, F26)
*/
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/cliente'
import type { Usuario } from '../api/tipos'
import { Aviso, Campo, useErrores } from '../componentes/comunes'
import { PixelIcono } from '../componentes/PixelIcono'
import { useSesion } from '../contexto/Sesion'

interface RespuestaSesion { token: string; usuario: Usuario }

function Marco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="ingreso-fondo">
      <div className="ingreso-caja">
        <div className="ingreso-marca"><PixelIcono nombre="gota" tam={44} />AgroAlert</div>
        <div className="ingreso-lema">Simula el riego de tu cultivo antes de instalarlo</div>
        <section className="panel">
          <h2 className="panel-titulo"><PixelIcono nombre="planta" tam={22} />{titulo}</h2>
          {children}
        </section>
      </div>
    </div>
  )
}

export function Ingresar() {
  const { entrar } = useSesion()
  const navegar = useNavigate()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [enviando, setEnviando] = useState(false)
  const err = useErrores()

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    setEnviando(true)
    try {
      const r = await api.post<RespuestaSesion>('/api/auth/ingreso', { correo, clave })
      entrar(r.token, r.usuario)
      navegar('/')
    } catch (ex) {
      err.mostrar(ex)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Marco titulo="Ingresar">
      <form onSubmit={enviar} noValidate>
        <Aviso>{err.general}</Aviso>
        <Campo id="correo" etiqueta="Correo" error={err.campos.correo}>
          <input id="correo" type="email" className={`form-control ${err.campos.correo ? 'is-invalid' : ''}`} value={correo}
            onChange={(e) => setCorreo(e.target.value)} autoComplete="email" autoFocus required />
        </Campo>
        <Campo id="clave" etiqueta="Contraseña" error={err.campos.clave}>
          <input id="clave" type="password" className={`form-control ${err.campos.clave ? 'is-invalid' : ''}`} value={clave}
            onChange={(e) => setClave(e.target.value)} autoComplete="current-password" required />
        </Campo>
        <button className="btn btn-primary btn-grande" disabled={enviando}>{enviando ? 'Entrando...' : 'Entrar'}</button>
        <div className="d-flex justify-content-between mt-3 small">
          <Link to="/registro">Crear una cuenta</Link>
          <Link to="/olvide-clave">Olvidé mi contraseña</Link>
        </div>
      </form>
    </Marco>
  )
}

export function Registro() {
  const { entrar } = useSesion()
  const navegar = useNavigate()
  const [f, setF] = useState({ nombre: '', correo: '', clave: '', repetir: '' })
  const [enviando, setEnviando] = useState(false)
  const err = useErrores()

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    if (f.clave !== f.repetir) return
    setEnviando(true)
    try {
      const r = await api.post<RespuestaSesion>('/api/auth/registro', { nombre: f.nombre, correo: f.correo, clave: f.clave })
      entrar(r.token, r.usuario)
      navegar('/')
    } catch (ex) {
      err.mostrar(ex)
    } finally {
      setEnviando(false)
    }
  }
  const distintas = f.repetir !== '' && f.clave !== f.repetir

  return (
    <Marco titulo="Crear cuenta">
      <form onSubmit={enviar} noValidate>
        <Aviso>{err.general}</Aviso>
        <Campo id="nombre" etiqueta="Nombre completo" error={err.campos.nombre}>
          <input id="nombre" className={`form-control ${err.campos.nombre ? 'is-invalid' : ''}`} value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })} autoComplete="name" autoFocus />
        </Campo>
        <Campo id="correo" etiqueta="Correo" error={err.campos.correo}>
          <input id="correo" type="email" className={`form-control ${err.campos.correo ? 'is-invalid' : ''}`} value={f.correo}
            onChange={(e) => setF({ ...f, correo: e.target.value })} autoComplete="email" />
        </Campo>
        <Campo id="clave" etiqueta="Contraseña" error={err.campos.clave} ayuda="Mínimo 8 caracteres.">
          <input id="clave" type="password" className={`form-control ${err.campos.clave ? 'is-invalid' : ''}`} value={f.clave}
            onChange={(e) => setF({ ...f, clave: e.target.value })} autoComplete="new-password" />
        </Campo>
        <Campo id="repetir" etiqueta="Repita la contraseña" error={distintas ? 'Las contraseñas no son iguales.' : undefined}>
          <input id="repetir" type="password" className={`form-control ${distintas ? 'is-invalid' : ''}`} value={f.repetir}
            onChange={(e) => setF({ ...f, repetir: e.target.value })} autoComplete="new-password" />
        </Campo>
        <button className="btn btn-primary btn-grande" disabled={enviando || distintas}>{enviando ? 'Creando...' : 'Crear cuenta'}</button>
        <div className="mt-3 small text-center">¿Ya tiene cuenta? <Link to="/ingresar">Ingresar</Link></div>
      </form>
    </Marco>
  )
}

export function OlvideClave() {
  const [correo, setCorreo] = useState('')
  const [listo, setListo] = useState('')
  const err = useErrores()
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    try {
      const r = await api.post<{ mensaje: string }>('/api/auth/olvide-clave', { correo })
      setListo(r.mensaje)
    } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Marco titulo="Recuperar contraseña">
      {listo ? <Aviso tipo="ok">{listo}</Aviso> : (
        <form onSubmit={enviar} noValidate>
          <p className="small">Escriba el correo de su cuenta y le mandamos un enlace para poner una contraseña nueva.</p>
          <Aviso>{err.general}</Aviso>
          <Campo id="correo" etiqueta="Correo" error={err.campos.correo}>
            <input id="correo" type="email" className={`form-control ${err.campos.correo ? 'is-invalid' : ''}`} value={correo}
              onChange={(e) => setCorreo(e.target.value)} autoFocus />
          </Campo>
          <button className="btn btn-primary btn-grande">Enviar enlace</button>
        </form>
      )}
      <div className="mt-3 small text-center"><Link to="/ingresar">Volver a ingresar</Link></div>
    </Marco>
  )
}

export function Restablecer() {
  const [params] = useSearchParams()
  const [clave, setClave] = useState('')
  const [listo, setListo] = useState('')
  const err = useErrores()
  const codigo = params.get('codigo') ?? ''
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    err.limpiar()
    try {
      const r = await api.post<{ mensaje: string }>('/api/auth/restablecer', { codigo, clave_nueva: clave })
      setListo(r.mensaje)
    } catch (ex) { err.mostrar(ex) }
  }
  return (
    <Marco titulo="Contraseña nueva">
      {listo ? (
        <><Aviso tipo="ok">{listo}</Aviso><Link className="btn btn-primary btn-grande" to="/ingresar">Ingresar</Link></>
      ) : !codigo ? (
        <Aviso>El enlace está incompleto. Ábralo otra vez desde el correo.</Aviso>
      ) : (
        <form onSubmit={enviar} noValidate>
          <Aviso>{err.general === 'Revise los campos marcados.' ? '' : err.general}</Aviso>
          <Campo id="clave" etiqueta="Contraseña nueva" error={err.campos.clave_nueva} ayuda="Mínimo 8 caracteres.">
            <input id="clave" type="password" className={`form-control ${err.campos.clave_nueva ? 'is-invalid' : ''}`} value={clave}
              onChange={(e) => setClave(e.target.value)} autoFocus autoComplete="new-password" />
          </Campo>
          <button className="btn btn-primary btn-grande">Guardar contraseña</button>
        </form>
      )}
    </Marco>
  )
}
