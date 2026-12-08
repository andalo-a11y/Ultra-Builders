# Spanish word list (glossary) for the app

Plan: `docs/adr/plan-spanish.md` (approved 2026-12-07). The app's words live in `src/lib/i18n/en.ts` (master) and
`src/lib/i18n/es.ts` (every key required; the build fails otherwise).

**For crew review.** These are the words Spanish-speaking crews in Colorado see. The aim is plain, short
construction Spanish as it is spoken on US job sites (Mexican and Central American Spanish), not textbook Spanish.
If a foreman or crew lead says "nobody says that, we say X", change it in `es.ts` and in this list.

## Rules
- Short. Buttons have little room on a phone (the rehearsal fails if a button's words overflow).
- Use "tú" (Entra, Toma una foto), not "usted". Friendly and direct, like a foreman talks.
- Money is always US dollars written the US way ($1,234.50). Dates use Spanish (7 dic 2026).
- Never translated: what people type (project names, notes, titles, comments, answers), people's and company names,
  stored status codes (only the word shown changes), history notes saved with a record, the RFI log CSV (the office's
  record), and proper nouns (Ultra Builders, Google, Dropbox, QuickBooks, Notion, CSV, PDF).
- Keep "RFI" as is: crews and architects already use the English letters. The full name is "Solicitud de información".

## The app

| English | Spanish | Note |
|---|---|---|
| Home | Inicio | |
| Time / Time clock | Horas | short; the page title |
| My Work | Mi trabajo | |
| Project Hub | Centro de obras | short form "Obras" in the phone bar |
| Projects | Proyectos | |
| Team | Equipo | |
| My settings | Mi configuración | |
| Sign out | Cerrar sesión | |
| More | Más | |
| Language | Idioma | EN / ES switch in the account menu |

## Time clock

| English | Spanish | Note |
|---|---|---|
| CLOCK IN | ENTRAR | big button |
| CLOCK OUT | SALIR | big button |
| Lunch | Almuerzo | |
| Switch job | Cambiar de obra | |
| Job / job site | Obra | |
| My crew | Mi cuadrilla | |
| Job pins | Ubicación de obras | |
| a.m. / p.m. | a.m. / p.m. | |

## Project Hub tabs

| English | Spanish | Note |
|---|---|---|
| Overview | Resumen | |
| Calendar | Calendario | |
| Schedule / Phases | Fases / Cronograma | |
| Plans & Documents | Planos y documentos | |
| RFIs | RFI | heading: Solicitudes de información (RFI) |
| Site Photos | Fotos de obra | |
| Punch List | Lista de pendientes | one item: "Pendiente" |
| Closeout | Cierre de obra | |
| Invoices | Facturas | |
| Estimates & Proposals | Cotizaciones | short so it fits the side menu |
| Change Orders | Órdenes de cambio | |
| Loan Draws | Estimaciones de pago | as used in Mexico for progress billing |
| Budget vs. Actual | Presupuesto vs. real | |
| Job Cost | Costo de obra | |

## Field words

| English | Spanish | Note |
|---|---|---|
| Inspection | Inspección | |
| Meeting | Junta | Mexican usage; "reunión" also understood |
| Deadline | Fecha límite | |
| Delivery | Entrega | |
| Site work | Trabajo en obra | |
| Milestone | Meta | |
| Baseline | Línea base | schedule baseline dates |
| Make-Ready (3-week lookahead) | Preparación | |
| Foreman | Capataz | |
| Crew | Cuadrilla | |
| Subcontractor | Subcontratista | |
| Lender | Prestamista | |
| Drywall | Tablaroca | Mexican usage; "drywall" is also common on Colorado sites |
| Framing | Marco | |
| Ball in court | Le toca a | who has to act next |

## Statuses (word shown only; the saved value stays English)

| English | Spanish |
|---|---|
| To do / Doing / Done | Por hacer / En progreso / Hecho |
| High / Medium / Low | Alta / Media / Baja |
| Draft / Submitted / Sent / Answered / Closed (RFI) | Borrador / Recibida / Enviada / Contestada / Cerrada |
| Overdue | Vencido / Vencida |

## Office & money (step 2, 2026-12-08) — new words for crew review

| English | Spanish | Note |
|---|---|---|
| Invoice / bill | Factura | |
| Vendor | Proveedor | |
| Paid / Partially paid / Unpaid / Overdue | Pagada / Pago parcial / Sin pagar / Vencida | invoice statuses (feminine: la factura) |
| Lien waiver (conditional / unconditional) | Renuncia de gravamen (condicional / incondicional) | |
| Retainage | Retención | |
| Draw / loan draw | Estimación de pago (short: Estimación) | "Estimación 3" = Draw #3 |
| Funded | Desembolsada | a draw the lender paid |
| Estimate type: proposal / estimate / quote / bid / contract | Propuesta / Estimado / Cotización / Oferta / Contrato | the tab is "Cotizaciones"; "Presupuesto" is kept for Budget |
| Change order | Orden de cambio; "CO #" stays CO | like RFI, the letters stay English |
| Budget vs. actual | Presupuesto vs. real | |
| Job cost | Costo de obra | |
| Job line (budget line) | Partida | |
| Closeout | Cierre de obra | |
| Punch item | Pendiente | |
| Discipline (drawings) | Especialidad | Arquitectura, Estructural, Civil / terreno, Mecánica / plomería… |
| Superseded / Void | Reemplazado / Anulado | documents |
| Assistant suggestions (website inbox) | Sugerencias del asistente | Aprobar / Rechazar; the Hub box "Needs Your Call" stays "Necesita tu decisión" (step 1) |
| Role (owner / admin / office / field) | Puesto (Dueño / Administrador / Oficina / Campo) | |
| Can handle money | Puede manejar dinero | |
| Foreman / foremen | Capataz / capataces | |
| Job pins / No job pin | Ubicación de obras / Obra sin ubicación | |
| Off site / On site | Fuera de la obra / En la obra | clock-in location flags |
| Client & sub views | Vistas de cliente y subcontratista | |
| My settings | Mi configuración | |

Stored values stay English (payment method, funding source, discipline, estimate type, project type, statuses): only the
word shown changes, so saved records, the nightly copy and CSV files are unchanged.

## Still English after step 2
- CSV exports from the Hub and the payroll / client-hours CSVs keep English column names (they go to QuickBooks,
  payroll and the client). Status words inside a Hub CSV follow the person's language.
- Error messages that come back from the server (e.g. "Couldn't save: …" details) and phone location errors.
- The Hub's "From clients & subs" tab (another change is in progress there).
- Money audit text on Job Cost (titles, notes, statuses written in the audit itself): it is record data.
- Emails, push reminders and the assistant's longer answers: later steps.
- Screen-reader announcements in the Hub's drag-and-drop boards, and history notes saved before or after.
