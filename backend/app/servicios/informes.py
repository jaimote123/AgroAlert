"""
AgroAlert - Informe de riego en PDF y en Word (F17, F18)
---------------------------------------------------------------------------
El contenido se arma UNA sola vez como una lista de bloques (título, párrafo,
tabla, imagen) y después se "dibuja" en PDF (reportlab) o en Word
(python-docx). Así los dos archivos salen con el mismo contenido y el mismo
orden, como pide el F18.

El informe no lleva logo: solo el nombre AgroAlert.
Las gráficas son imágenes PNG hechas con matplotlib.
"""
import io
import pathlib
from xml.sax.saxutils import escape
from dataclasses import dataclass, field
from datetime import datetime

import matplotlib

matplotlib.use("Agg")  # sin ventana: se dibuja directo a imagen
import matplotlib.pyplot as plt  # noqa: E402
from docx import Document  # noqa: E402
from docx.enum.text import WD_ALIGN_PARAGRAPH  # noqa: E402
from docx.shared import Cm, Pt, RGBColor  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.enums import TA_CENTER  # noqa: E402
from reportlab.lib.pagesizes import letter  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import cm  # noqa: E402
from reportlab.platypus import (Image, Paragraph, SimpleDocTemplate, Spacer,  # noqa: E402
                                Table, TableStyle)

from reportlab.pdfbase import pdfmetrics  # noqa: E402
from reportlab.pdfbase.ttfonts import TTFont  # noqa: E402

from ..modelos.tablas import Lectura, Simulacion  # noqa: E402
from .formato import numero  # noqa: E402
from .simulador import formato_duracion  # noqa: E402

# Paleta de la guía de estilo (documento de diseño)
TIERRA, PASTO, AGUA, CIELO, NARANJA, CREMA = "#5B3A29", "#4CAF50", "#3FA7E0", "#87CEEB", "#F5A623", "#FFF4D6"
ESTADOS = {"PENDIENTE": "Pendiente", "CALCULADA": "Calculada", "EN_CURSO": "En curso", "PAUSADA": "Pausada",
           "TERMINADA": "Terminada", "AGUA_AGOTADA": "Agua agotada", "DETENIDA": "Detenida"}
TIPOS_ALERTA = {"RIEGO_TERMINADO": "Riego terminado", "AGUA_AGOTADA": "Agua agotada", "TANQUE_BAJO": "Tanque bajo"}
SECCIONES_VALIDAS = ("graficas", "lecturas", "alertas")

# Fuente del PDF: DejaVu Sans, que viene dentro de matplotlib. Las fuentes
# básicas del PDF no tienen signos como ² ≥ −, y así no hay que instalar nada.
_FUENTES = pathlib.Path(matplotlib.get_data_path()) / "fonts" / "ttf"
pdfmetrics.registerFont(TTFont("DejaVu", str(_FUENTES / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DejaVu-Bold", str(_FUENTES / "DejaVuSans-Bold.ttf")))
pdfmetrics.registerFontFamily("DejaVu", normal="DejaVu", bold="DejaVu-Bold",
                              italic="DejaVu", boldItalic="DejaVu-Bold")


@dataclass
class Bloque:
    tipo: str                       # titulo | parrafo | tabla | imagen
    texto: str = ""
    encabezados: list[str] = field(default_factory=list)
    filas: list[list[str]] = field(default_factory=list)
    imagen: bytes = b""


# ---------------------------------------------------------------------------
#  Gráficas
# ---------------------------------------------------------------------------
def _grafica(minutos, series: list[tuple[str, list, str]], ylabel: str, alertas, titulo: str) -> bytes:
    fig, ax = plt.subplots(figsize=(7.2, 2.7), dpi=130)
    for nombre, valores, color in series:
        pares = [(m, v) for m, v in zip(minutos, valores) if v is not None]
        if pares:
            ax.step([p[0] for p in pares], [p[1] for p in pares], where="post",
                    color=color, linewidth=2.2, label=nombre)
    for a in alertas:
        ax.axvline(a.minuto, color=NARANJA, linestyle="--", linewidth=1.3)
        ax.annotate(TIPOS_ALERTA[a.tipo], (a.minuto, ax.get_ylim()[1]), fontsize=7, color=TIERRA,
                    rotation=90, va="top", ha="right")
    ax.set_title(titulo, fontsize=10, color=TIERRA, loc="left", fontweight="bold")
    ax.set_xlabel("Minuto del riego", fontsize=8)
    ax.set_ylabel(ylabel, fontsize=8)
    ax.tick_params(labelsize=7)
    ax.grid(alpha=0.25)
    if len(series) > 1:
        ax.legend(fontsize=7, frameon=False)
    for borde in ax.spines.values():
        borde.set_color(TIERRA)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    return buf.getvalue()


def graficas(sim: Simulacion, lecturas: list[Lectura]) -> list[tuple[str, bytes]]:
    m = [lec.minuto for lec in lecturas]
    return [
        ("Nivel del tanque", _grafica(m, [("Tanque", [x.nivel_tanque_l for x in lecturas], AGUA)],
                                      "Litros", sim.alertas, "Nivel del tanque")),
        ("Humedad del suelo", _grafica(m, [("Humedad", [x.humedad_suelo_pct for x in lecturas], PASTO)],
                                       "%", sim.alertas, "Humedad del suelo")),
        ("Litros usados", _grafica(m, [("Litros usados", [x.litros_usados for x in lecturas], TIERRA)],
                                   "Litros", sim.alertas, "Litros usados")),
        ("Temperatura y caudal", _grafica(m, [("Temperatura (°C)", [x.temperatura_c for x in lecturas], NARANJA),
                                              ("Caudal (L/min)", [x.caudal_lmin for x in lecturas], CIELO)],
                                          "Valor", sim.alertas, "Sensores: temperatura y caudal")),
    ]


# ---------------------------------------------------------------------------
#  Contenido (igual para PDF y Word)
# ---------------------------------------------------------------------------
def contenido(sim: Simulacion, lecturas: list[Lectura], secciones: set[str], quien: str) -> list[Bloque]:
    s, c, si, mi = sim.sector, sim.clima, sim.sistema, sim.micro
    cultivo = s.etapa.cultivo
    b: list[Bloque] = [
        Bloque("parrafo", f"Simulación n.º {sim.id} · Estado: {ESTADOS[sim.estado]} · "
                          f"Generado el {datetime.now():%d/%m/%Y a las %H:%M} por {quien}"),
        Bloque("titulo", "1. Parcela y sector"),
        Bloque("tabla", encabezados=["Dato", "Valor"], filas=[
            ["Parcela", f"{s.parcela.nombre} ({numero(s.parcela.area_m2, 2)} m², suelo {s.parcela.tipo_suelo.nombre.lower()})"],
            ["Sector", f"{s.nombre} · {s.valvula}"],
            ["Área del sector", f"{numero(s.area_m2, 2)} m²"],
            ["Cultivo y etapa", f"{cultivo.nombre} · {s.etapa.nombre} (Kc {numero(sim.kc, 2)})"],
            ["Humedad ideal del suelo", f"{numero(cultivo.humedad_ideal_pct)} %"],
            ["Humedad del suelo al empezar", "—" if sim.humedad_inicial_pct is None
             else f"{numero(sim.humedad_inicial_pct, 1)} %"],
            ["Hora de inicio", f"{sim.hora_inicio:%d/%m/%Y %H:%M}"],
        ]),
        Bloque("titulo", "2. Clima, sistema de riego y microcontrolador"),
        Bloque("tabla", encabezados=["Dato", "Valor"], filas=[
            ["Clima", c.nombre],
            ["Temperatura máx. / mín.", f"{numero(c.temp_max_c, 1)} °C / {numero(c.temp_min_c, 1)} °C"],
            ["Humedad relativa", f"{numero(c.humedad_relativa_pct)} %"],
            ["Lluvia del día / horas de sol", f"{numero(c.lluvia_mm, 1)} mm / {numero(c.horas_sol, 1)} h"],
            ["Sistema de riego", f"{si.nombre} · eficiencia {numero(si.eficiencia_pct)} %"],
            ["Emisores", f"{numero(si.caudal_emisor_lh, 1)} L/h × {numero(si.emisores_m2, 4)} por m²"],
            ["Agua en el tanque al empezar", f"{numero(sim.reserva_tanque_l)} L"
             + (f" de {numero(sim.tanque_capacidad_l)} L" if sim.tanque_capacidad_l else "")],
            ["Microcontrolador", f"{mi.nombre} ({mi.chip}, {numero(mi.voltaje_v, 1)} V, lee cada {mi.frecuencia_lectura_s} s)"],
            ["Sensores conectados", "; ".join(f"{x.sensor.nombre} {x.sensor.modelo} en {x.pin}" for x in mi.conexiones) or "Ninguno"],
        ]),
        Bloque("titulo", "3. Cálculo paso a paso"),
    ]
    if sim.eto_mm is None:
        b.append(Bloque("parrafo", "Esta simulación todavía no se ha calculado."))
        return b
    metodo = "FAO-56 Penman-Monteith" if sim.metodo_eto == "penman" else "Hargreaves-Samani"
    b.append(Bloque("tabla", encabezados=["Paso", "Fórmula", "Resultado"], filas=[
        ["Evapotranspiración de referencia", f"ETo ({metodo})", f"{numero(sim.eto_mm, 2)} mm/día"],
        ["Necesidad del cultivo", f"ETc = ETo × Kc = {numero(sim.eto_mm, 2)} × {numero(sim.kc, 2)}", f"{numero(sim.etc_mm, 2)} mm"],
        ["Lluvia efectiva", f"Pe = {numero(c.lluvia_mm, 1)} mm × {numero(sim.lluvia_efectiva_pct)} %", f"{numero(sim.lluvia_efectiva_mm, 2)} mm"],
        ["Riego neto", "máx(ETc − Pe, 0)" if sim.deficit_pct is None else
         f"máx(ETc − Pe, 0) × déficit del suelo {numero(sim.deficit_pct)} %", f"{numero(sim.riego_neto_mm, 2)} mm"],
        ["Riego bruto", f"neto ÷ {numero(si.eficiencia_pct)} %", f"{numero(sim.riego_bruto_mm, 2)} mm"],
        ["Agua necesaria", f"bruto × {numero(s.area_m2, 2)} m²", f"{numero(sim.litros_necesarios, 1)} L"],
        ["Caudal total", "caudal emisor × emisores/m² × área", f"{numero(sim.caudal_total_lh, 1)} L/h"],
        ["Duración del riego", "litros ÷ caudal total", formato_duracion(sim.duracion_min or 0)],
        ["¿Alcanza el tanque?", f"{numero(sim.reserva_tanque_l)} L ≥ {numero(sim.litros_necesarios)} L",
         "Sí" if sim.reserva_tanque_l >= (sim.litros_necesarios or 0) else
         f"No: faltan {numero((sim.litros_necesarios or 0) - sim.reserva_tanque_l)} L"],
    ]))
    n = 4
    if "graficas" in secciones and lecturas:
        b.append(Bloque("titulo", f"{n}. Gráficas de la simulación"))
        b.append(Bloque("parrafo", "Las líneas naranjas punteadas marcan el momento de cada alerta."))
        for nombre, png in graficas(sim, lecturas):
            b.append(Bloque("imagen", texto=nombre, imagen=png))
        n += 1
    if "alertas" in secciones:
        b.append(Bloque("titulo", f"{n}. Alertas"))
        if sim.alertas:
            b.append(Bloque("tabla", encabezados=["Minuto", "Tipo", "Mensaje", "Fecha"], filas=[
                [str(a.minuto), TIPOS_ALERTA[a.tipo], a.mensaje, f"{a.creada_en:%d/%m/%Y %H:%M}"] for a in sim.alertas]))
        else:
            b.append(Bloque("parrafo", "Todavía no ha salido ninguna alerta."))
        n += 1
    if "lecturas" in secciones and lecturas:
        b.append(Bloque("titulo", f"{n}. Lecturas de los sensores"))
        salto = max(1, len(lecturas) // 25)          # máximo unas 25 filas para no llenar páginas
        muestra = lecturas[::salto]
        if muestra[-1] is not lecturas[-1]:
            muestra.append(lecturas[-1])
        b.append(Bloque("parrafo", f"Se muestran {len(muestra)} de {len(lecturas)} lecturas."))
        b.append(Bloque("tabla", encabezados=["Min", "Litros usados", "Tanque (L)", "Humedad (%)", "Temp. (°C)", "Caudal (L/min)"],
                        filas=[[str(x.minuto), numero(x.litros_usados, 1), numero(x.nivel_tanque_l, 1),
                                numero(x.humedad_suelo_pct, 1), numero(x.temperatura_c, 1), numero(x.caudal_lmin, 2)]
                               for x in muestra]))
    return b


# ---------------------------------------------------------------------------
#  PDF
# ---------------------------------------------------------------------------
def a_pdf(bloques: list[Bloque], titulo: str) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=2 * cm, rightMargin=2 * cm,
                            topMargin=1.8 * cm, bottomMargin=1.8 * cm, title=titulo, author="AgroAlert")
    estilos = getSampleStyleSheet()
    st_titulo = ParagraphStyle("t", parent=estilos["Title"], fontName="DejaVu-Bold",
                               textColor=colors.HexColor(TIERRA), fontSize=20)
    st_h = ParagraphStyle("h", parent=estilos["Heading2"], fontName="DejaVu-Bold",
                          textColor=colors.HexColor(TIERRA), spaceBefore=10)
    st_p = ParagraphStyle("p", parent=estilos["BodyText"], fontName="DejaVu", fontSize=9.5, leading=13)
    st_celda = ParagraphStyle("c", parent=st_p, fontSize=8.5, leading=11)
    st_pie = ParagraphStyle("pie", parent=st_p, fontSize=8, alignment=TA_CENTER, textColor=colors.grey)

    historia = [Paragraph("AgroAlert", st_titulo), Paragraph(escape(titulo), st_h)]
    for bl in bloques:
        if bl.tipo == "titulo":
            historia.append(Paragraph(escape(bl.texto), st_h))
        elif bl.tipo == "parrafo":
            historia.append(Paragraph(escape(bl.texto), st_p))
        elif bl.tipo == "imagen":
            historia += [Image(io.BytesIO(bl.imagen), width=17 * cm, height=6.4 * cm), Spacer(1, 4)]
        elif bl.tipo == "tabla":
            datos = [[Paragraph(f"<b>{escape(h)}</b>", st_celda) for h in bl.encabezados]]
            datos += [[Paragraph(escape(str(v)), st_celda) for v in fila] for fila in bl.filas]
            ancho = 17 * cm / len(bl.encabezados)
            anchos = [5 * cm, 12 * cm] if len(bl.encabezados) == 2 else [ancho] * len(bl.encabezados)
            if bl.encabezados[:2] == ["Paso", "Fórmula"]:
                anchos = [4.5 * cm, 8.5 * cm, 4 * cm]
            if bl.encabezados[:2] == ["Minuto", "Tipo"]:
                anchos = [1.6 * cm, 3 * cm, 9.4 * cm, 3 * cm]
            t = Table(datos, colWidths=anchos, repeatRows=1)
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(PASTO)),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor(CREMA)]),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor(TIERRA)),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]))
            historia += [t, Spacer(1, 6)]
    historia += [Spacer(1, 12), Paragraph("Informe generado por AgroAlert · simulación de riego con alertas", st_pie)]

    def numerar(canvas, documento):
        canvas.setFont("DejaVu", 8)
        canvas.setFillColor(colors.grey)
        canvas.drawRightString(letter[0] - 2 * cm, 1 * cm, f"Página {documento.page}")

    doc.build(historia, onFirstPage=numerar, onLaterPages=numerar)
    return buf.getvalue()


# ---------------------------------------------------------------------------
#  Word
# ---------------------------------------------------------------------------
def a_word(bloques: list[Bloque], titulo: str) -> bytes:
    doc = Document()
    for sec in doc.sections:
        sec.left_margin = sec.right_margin = Cm(2)
        sec.top_margin = sec.bottom_margin = Cm(1.8)
    normal = doc.styles["Normal"]
    normal.font.name, normal.font.size = "Arial", Pt(10)
    tierra = RGBColor.from_string(TIERRA[1:])

    h = doc.add_heading("AgroAlert", level=0)
    for r in h.runs:
        r.font.color.rgb = tierra
    doc.add_heading(titulo, level=1)
    for bl in bloques:
        if bl.tipo == "titulo":
            p = doc.add_heading(bl.texto, level=2)
            for r in p.runs:
                r.font.color.rgb = tierra
        elif bl.tipo == "parrafo":
            doc.add_paragraph(bl.texto)
        elif bl.tipo == "imagen":
            doc.add_picture(io.BytesIO(bl.imagen), width=Cm(17))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        elif bl.tipo == "tabla":
            t = doc.add_table(rows=1, cols=len(bl.encabezados))
            t.style = "Light Grid Accent 6"
            for celda, texto in zip(t.rows[0].cells, bl.encabezados):
                celda.text = texto
                celda.paragraphs[0].runs[0].bold = True
            for fila in bl.filas:
                celdas = t.add_row().cells
                for celda, texto in zip(celdas, fila):
                    celda.text = str(texto)
            for fila in t.rows:
                for celda in fila.cells:
                    for p in celda.paragraphs:
                        for r in p.runs:
                            r.font.size = Pt(9)
            doc.add_paragraph()
    pie = doc.add_paragraph("Informe generado por AgroAlert · simulación de riego con alertas")
    pie.alignment = WD_ALIGN_PARAGRAPH.CENTER
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
