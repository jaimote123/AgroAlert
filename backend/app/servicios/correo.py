"""
AgroAlert - Envío de correos (F26)
---------------------------------------------------------------------------
Usa el SMTP configurado en el .env. Si SMTP_HOST está vacío (computador de
desarrollo) el correo NO se envía: se escribe en la consola del backend para
poder copiar el enlace y probar.
"""
import logging
import smtplib
from email.message import EmailMessage

from ..nucleo.config import config

log = logging.getLogger("agroalert.correo")


def enviar(para: str, asunto: str, texto: str, html: str | None = None) -> bool:
    cfg = config()
    if not cfg.SMTP_HOST:
        log.warning("SMTP sin configurar. Correo para %s\nAsunto: %s\n%s", para, asunto, texto)
        return False
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = cfg.SMTP_REMITENTE, para, asunto
    msg.set_content(texto)
    if html:
        msg.add_alternative(html, subtype="html")
    try:
        with smtplib.SMTP(cfg.SMTP_HOST, cfg.SMTP_PUERTO, timeout=15) as smtp:
            smtp.starttls()
            if cfg.SMTP_USUARIO:
                smtp.login(cfg.SMTP_USUARIO, cfg.SMTP_CLAVE)
            smtp.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError):
        log.exception("No se pudo enviar el correo a %s", para)
        return False
