const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const router = express.Router();

// Inicializar base de datos SQLite
const dbPath = path.join(__dirname, '..', 'auditorias.db');
const db = new DatabaseSync(dbPath);
db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios_evaluados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    whatsapp TEXT UNIQUE,
    suscrito INTEGER DEFAULT 0,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

/* ─── Fallback local cuando Gemini no está disponible ─────────────────── */
function fallbackEvaluation({ nombre, empresa, sector }) {
  const baseFindings = [
    { art: 'Art. 6, num 2.2', topic: 'Pisos',                  cat: 'Infraestructura', priority: 'Crítica', observation: 'Material no impermeable ni antideslizante.',           action: 'Aplicar recubrimiento epóxico con declive sanitario.', detail: 'Los pisos deben ser impermeables, antideslizantes y con pendiente ≥2% hacia drenajes (Art. 6).' },
    { art: 'Art. 6, num 2.3', topic: 'Paredes',                cat: 'Infraestructura', priority: 'Alta',    observation: 'Uniones rectas, sin media caña.',                       action: 'Instalar perfiles sanitarios de media caña en uniones.',   detail: 'Las uniones pared-piso y pared-pared deben ser en media caña para facilitar limpieza y evitar acumulación.' },
    { art: 'Art. 6, num 2.4', topic: 'Techos',                 cat: 'Infraestructura', priority: 'Alta',    observation: 'Acabado rugoso que dificulta limpieza.',               action: 'Aplicar acabado liso lavable en techos.',        detail: 'Techos con acabado liso, colores claros, sin grietas ni desprendimientos.' },
    { art: 'Art. 6, num 2.5', topic: 'Ventanas y Puertas',     cat: 'Infraestructura', priority: 'Alta',    observation: 'Sin anjeo ni protección contra plagas.',                action: 'Instalar mallas y burletes en ventanas/puertas.', detail: 'Todas las aberturas deben tener protección contra insectos y roedores.' },
    { art: 'Art. 6, num 3',   topic: 'Agua Potable',           cat: 'Infraestructura', priority: 'Crítica', observation: 'Tanque de almacenamiento sin certificación sanitaria.', action: 'Realizar limpieza y cloración del tanque.',     detail: 'Agua potable con cloro residual 0.3-2.0 ppm, tanque con tapa y protección.' },
    { art: 'Art. 6, num 5',   topic: 'Disposición de Residuos', cat: 'Infraestructura', priority: 'Alta',    observation: 'Residuos expuestos sin separación.',                    action: 'Implementar programa de gestión de residuos.',    detail: 'Residuos en recipientes con tapa, identificados, retiro frecuente.' },
    { art: 'Art. 8',          topic: 'Material de Equipos',     cat: 'Equipos',         priority: 'Crítica', observation: 'Superficies de madera en contacto con alimentos.',      action: 'Sustituir por acero inoxidable 304 o polietileno.', detail: 'Superficies de contacto: acero inoxidable, polietileno HD, materiales inertes.' },
    { art: 'Art. 10',         topic: 'Estado de Equipos',       cat: 'Equipos',         priority: 'Media',   observation: 'Equipos con óxido o desgaste visible.',                 action: 'Reparar o reemplazar equipos deteriorados.',     detail: 'Equipos en buen estado, funcionamiento correcto, sin óxido ni grietas.' },
    { art: 'Art. 13',         topic: 'Higiene del Personal',    cat: 'Personal',        priority: 'Alta',    observation: 'Falta uniforme reglamentario completo.',               action: 'Dotar de uniforme, cofia, tapabocas y calzado sanitario.', detail: 'Uniforme completo: gorro/cofia, tapabocas, bata, calzado cerrado, uñas cortas, sin joyas.' },
    { art: 'Art. 11',         topic: 'Exámenes Médicos',        cat: 'Personal',        priority: 'Alta',    observation: 'Carnet de manipulación sin actualizar.',               action: 'Gestionar renovación de exámenes médicos anuales.', detail: 'Certificado médico vigente, exámenes: coprológico, serología, frotis de garganta.' },
    { art: 'Art. 12',         topic: 'Capacitación BPM',        cat: 'Personal',        priority: 'Media',   observation: 'No se evidenció programa de capacitación.',            action: 'Implementar programa mínimo 10 h anuales en BPM.', detail: 'Capacitación documentada en BPM, higiene, manipulación. Mínimo 10 horas/año.' },
    { art: 'Art. 17',         topic: 'Flujo de Producción',    cat: 'Procesos',        priority: 'Media',   observation: 'Riesgo de contaminación cruzada en planta.',           action: 'Rediseñar flujo unidireccional sucio→limpio.',  detail: 'Flujo de producción unidireccional: recepción → almacenamiento → proceso → empaque → despacho.' },
    { art: 'Art. 19',         topic: 'Temperaturas',            cat: 'Procesos',        priority: 'Crítica', observation: 'Sin control documentado de temperaturas.',              action: 'Instalar termómetros y llevar registro diario.', detail: 'Refrigeración ≤4°C, congelación ≤-18°C, cocción ≥74°C, registro cada 4 horas.' },
    { art: 'Art. 21',         topic: 'Almacenamiento',          cat: 'Procesos',        priority: 'Alta',    observation: 'Materias primas y producto terminado sin separación.', action: 'Organizar almacenamiento con separación física.', detail: 'Separación: materias primas, producto en proceso, terminado, devoluciones, químicos.' },
    { art: 'Art. 26, num 1',  topic: 'POES',                   cat: 'Saneamiento',     priority: 'Alta',    observation: 'Plan de limpieza y desinfección no documentado.',       action: 'Redactar e implementar POES por áreas.',         detail: 'POES: frecuencia, producto, concentración, responsable, verificación para cada área.' },
    { art: 'Art. 26, num 3',  topic: 'Control de Plagas',      cat: 'Saneamiento',     priority: 'Alta',    observation: 'Sin barreras físicas ni registro de fumigaciones.',    action: 'Instalar barreras y contratar servicio profesional.', detail: 'Programa integrado: mallas, trampas de luz UV, cebaderos, registro mensual.' },
    { art: 'Art. 31',         topic: 'Trazabilidad',            cat: 'Calidad',         priority: 'Media',   observation: 'No hay sistema de trazabilidad implementado.',          action: 'Implementar sistema de loteo y registro.',       detail: 'Trazabilidad: registro de lote, fechas, proveedor, cliente. Materia prima → producto terminado.' },
    { art: 'Art. 39',         topic: 'Transporte Sanitario',    cat: 'Transporte',      priority: 'Alta',    observation: 'Vehículo de transporte sin condiciones sanitarias.',   action: 'Adecuar vehículo: material lavable, temperatura controlada.', detail: 'Vehículos con superficies lisas, lavables, tapa hermética, temperatura controlada si aplica.' },
    { art: 'Art. 6, num 4',   topic: 'Iluminación',             cat: 'Infraestructura', priority: 'Media',   observation: 'Iluminación insuficiente o sin protección.',            action: 'Instalar iluminación ≥540 lux con protectores.', detail: 'Iluminación natural/artificial ≥540 lux en áreas de producción, lámparas con protector antivandálico.' },
    { art: 'Art. 6, num 2.6', topic: 'Ventilación',             cat: 'Infraestructura', priority: 'Media',   observation: 'Ventilación inadecuada, condensación visible.',         action: 'Mejorar sistema de ventilación y extracción.',   detail: 'Ventilación suficiente para evitar condensación, olores, y acumulación de calor.' },
  ];

  const seed = ((nombre?.length || 5) + (empresa?.length || 5)) % 100;
  const seededRandom = (offset) => ((seed * 13 + offset * 7) % 100) / 100;

  const findings = baseFindings.map((f, i) => {
    const ok = seededRandom(i) > 0.45;
    return {
      art: f.art,
      topic: f.topic,
      cat: f.cat,
      ok,
      priority: f.priority,
      observation: ok ? 'Cumple con el requisito normativo.' : f.observation,
    };
  });

  const okCount = findings.filter((f) => f.ok).length;
  const score = Math.round((okCount / findings.length) * 100);
  const status = score >= 80 ? 'CONFORME' : score >= 50 ? 'RIESGO MODERADO' : 'INCUMPLIMIENTO CRÍTICO';

  const recommendations = findings
    .filter((f) => !f.ok)
    .map((f) => {
      const bf = baseFindings.find((b) => b.topic === f.topic);
      return {
        topic: f.topic,
        priority: f.priority,
        action: bf?.action || 'Implementar acción correctiva.',
        detail: bf?.detail || f.observation,
      };
    });

  return { score, status, findings, recommendations, _fallback: true };
}

/* ─── Endpoint POST /api/evaluate ────────────────────────────────────── */
router.post('/evaluate', async (req, res) => {
  try {
    const { nombre, empresa, email, whatsapp, sector, imagen } = req.body;

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'API key de Gemini no configurada.' });
    }

    if (!nombre || !empresa || !sector) {
      return res.status(400).json({ error: 'Faltan datos obligatorios (nombre, empresa, sector).' });
    }

    // Verificar si el usuario ya realizó una evaluación gratis y no está suscrito
    if (email || whatsapp) {
      const stmtCheck = db.prepare('SELECT * FROM usuarios_evaluados WHERE (email = ? OR whatsapp = ?) AND suscrito = 0');
      const row = stmtCheck.get(email || '', whatsapp || '');
      if (row) {
        return res.status(403).json({
          error: 'Límite de auditoría gratuita excedido. Por favor, adquiera una suscripción para realizar más auditorías.'
        });
      }
    }

    /* ── Intentar Gemini ── */
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash' });

      const PROMPT = `
Eres un auditor sanitario experto del INVIMA, especializado en la **Resolución 2674 de 2013** de Colombia, que regula los requisitos sanitarios para establecimientos de alimentos y bebidas.

Tu misión es realizar una AUDITORÍA EXHAUSTIVA de cumplimiento normativo. Recibirás:
1. Datos del establecimiento (nombre, sector, etc.)
2. Una o más FOTOGRAFÍAS del establecimiento

Debes ANALIZAR CADA IMAGEN EN DETALLE, extrayendo toda la evidencia visual posible, y cruzarla contra CADA ARTÍCULO de la resolución. Lo que no puedas ver en las imágenes, evalúalo basado en el sector y tipo de establecimiento.

## DATOS DEL ESTABLECIMIENTO
- Responsable: ${nombre}
- Empresa: ${empresa}
- Correo: ${email}
- WhatsApp: ${whatsapp}
- Sector: ${sector}

## INSTRUCCIONES DE ANÁLISIS VISUAL (IMÁGENES)

Si recibiste imágenes, analiza DETALLADAMENTE cada una buscando:

### 1. INFRAESTRUCTURA (visible en imágenes)
- PISOS: material (epóxico, cerámica, concreto pulido), color, declive visible, drenajes, grietas, desgaste, limpieza general, acumulación de agua/residuos
- PAREDES: material (baldosa, pintura epóxica), color (claro/oscuro), uniones (media caña o rectas), grietas, desprendimientos, manchas de humedad
- TECHOS: acabado (liso/rugoso), altura, condensación visible, desprendimientos, luminarias (con protector o sin él)
- VENTANAS: mallas contra insectos, burletes, roturas, cercanía a áreas de producción
- PUERTAS: material (liso/rugoso, madera/metal), cierre automático, separación con el piso, protección inferior
- ILUMINACIÓN: tipo de lámparas, protectores antivandálicos, nivel de luz percibido, ubicación sobre áreas de producción
- VENTILACIÓN: extractores visibles, flujo de aire, condensación en techos/paredes, olores, ventilación natural
- LAVAMANOS: presencia, tipo (pedal/codo/sensor), jabón, toallas desechables, papelera, señalización
- DRENAJES: rejillas, trampas de grasa, flujo de agua, olores, limpieza
- ALMACENAMIENTO DE AGUA: tanque visible, tapa, protección, limpieza aparente

### 2. EQUIPOS (visible en imágenes)
- MATERIAL: acero inoxidable (grado alimenticio), polietileno, color, oxidación, corrosión, desgaste
- ESTADO: limpieza general, residuos adheridos, funcionamiento aparente, calibraciones visibles
- DISEÑO SANITARIO: superficies lisas, sin grietas, soldaduras pulidas, esquinas redondeadas, sin tornillos expuestos
- UBICACIÓN: separación de paredes y piso, facilidad de limpieza alrededor
- TABLAS DE PICAR: material (polietileno/madera), color por alimento, rayaduras profundas, limpieza
- REFRIGERACIÓN: temperatura visible en display, estado de empaques, condensación, acumulación de hielo, organización interna

### 3. PERSONAL (visible en imágenes si hay personas)
- UNIFORME: bata o overol, color claro, limpio, botones, bolsillos externos
- GORRO/COFIA: cubrimiento total del cabello, tipo, uso correcto
- TAPABOCAS: cubrimiento de nariz y boca, tipo (desechable/tela), uso correcto
- CALZADO: cerrado, antideslizante, limpio, tipo sanitario
- MANOS: uñas cortas, sin esmalte, sin joyas (anillos, pulseras, relojes)
- COMPORTAMIENTO: consumo de alimentos en área, uso de celular, contaminación cruzada aparente

### 4. PROCESOS Y ALMACENAMIENTO (visible en imágenes)
- RECEPCIÓN: área separada, condiciones de descarga, plataforma, protección contra clima
- ALMACENAMIENTO: estanterías (material, limpieza), separación de materias primas/producto terminado/químicos, altura del piso, distancia de paredes, ventilación
- ROTULACIÓN: fechas de vencimiento visibles, lote, condiciones de conservación, etiquetas legibles, idioma español
- CONTAMINACIÓN CRUZADA: separación de alimentos crudos/cocidos, tablas de colores, utensilios por tipo, zonas
- TEMPERATURA: termómetros visibles, registros, cadena de frío aparente
- EMPAQUE: material apto para alimentos, sellado, etiquetado, condiciones del área de empaque

### 5. SANEAMIENTO (visible en imágenes)
- LIMPIEZA GENERAL: estado de pisos, paredes, equipos, techos, ausencia de suciedad, polvo, telarañas, moho
- CONTROL DE PLAGAS: mallas en ventanas, burletes en puertas, trampas de luz UV, cebaderos, estaciones de monitoreo, electrocutadores, ausencia de excretas/insectos/roedores
- PRODUCTOS QUÍMICOS: almacenamiento separado de alimentos, rotulación clara, hojas de seguridad visibles
- RESIDUOS: recipientes con tapa, bolsa, identificación, separación, frecuencia de retiro, área de almacenamiento
- LAVAMANOS: dotado (jabón, toallas, papelera), uso evidente, señalización de lavado de manos

### 6. DOCUMENTACIÓN (no visible, evaluar por sector)
- POES: procedimientos de limpieza documentados, frecuencia, productos, responsables
- REGISTROS: temperaturas, limpieza, capacitaciones, control de plagas, proveedores
- TRAZABILIDAD: sistema de loteo, registro de producción, materias primas
- PLANES: muestreo, control de calidad, manejo de quejas

## LISTA COMPLETA DE ARTÍCULOS A EVALUAR (Res. 2674/2013)

Genera hallazgos que cubran la mayoría de estos puntos. Para cada uno, usa la evidencia de las imágenes si están disponibles:

### TÍTULO II - CONDICIONES GENERALES (Arts. 3-16)
- Art. 4: Ubicación del establecimiento (accesible, alejado de focos de contaminación)
- Art. 5: Diseño y distribución (flujo unidireccional, áreas separadas)
- Art. 6, num 1: Abastecimiento de agua potable (presión, temperatura, cantidad suficiente)
- Art. 6, num 2.1: Pisos - material impermeable, antideslizante, sin grietas, con declive
- Art. 6, num 2.2: Pisos - drenajes con sifón, rejillas, trampas de grasa
- Art. 6, num 2.3: Paredes - lisas, colores claros, uniones en media caña
- Art. 6, num 2.4: Techos - acabado liso, colores claros, fáciles de limpiar
- Art. 6, num 2.5: Ventanas y puertas - protección contra plagas, superficies lisas
- Art. 6, num 2.6: Iluminación - ≥540 lux en zonas de producción, ≥220 lux en otras
- Art. 6, num 2.7: Lámparas con protectores antivandálicos
- Art. 6, num 2.8: Ventilación - suficiente para evitar condensación, olores, contaminación
- Art. 6, num 3: Almacenamiento de agua - tanque con tapa, limpio, potable
- Art. 6, num 4: Disposición de basuras - recipientes con tapa, separación, retiro frecuente
- Art. 6, num 5: Servicios sanitarios - separados, ventilados, con elementos de higiene
- Art. 7: Lavamanos - dotados, tipo pedal/sensor, jabón, toallas desechables
- Art. 8: Equipos - acero inoxidable o polietileno, diseño sanitario, sin madera
- Art. 9: Vestidores - separados del área de producción, casilleros

### TÍTULO III - PERSONAL (Arts. 10-14)
- Art. 10: Estado de salud - certificado médico vigente, libre de enfermedades transmisibles
- Art. 11: Exámenes médicos - anuales: coprológico, serología, frotis de garganta
- Art. 12: Capacitación - programa mínimo 10 horas anuales, certificado
- Art. 13: Higiene - uniforme completo, cofia, tapabocas, calzado cerrado, uñas cortas, sin joyas
- Art. 14: Restricciones - no comer/fumar/maquillarse en áreas de producción

### TÍTULO IV - PROCESOS (Arts. 15-28)
- Art. 15: Recepción de materias primas - control de proveedores, verificación
- Art. 16: Almacenamiento - condiciones según tipo, separación de químicos
- Art. 17: Flujo de producción - unidireccional, sin retrocesos
- Art. 18: Contaminación cruzada - separación de operaciones, utensilios por área
- Art. 19: Temperaturas - control de frío/calor, registro, termómetros calibrados
- Art. 20: Rotulado - fechas, lote, condiciones de conservación, ingredientes
- Art. 21: Empaque - material apto para alimentos, condiciones higiénicas
- Art. 22: Agua en proceso - potable, hielo potable
- Art. 23: Aditivos - autorizados, dosificación controlada
- Art. 24: Devoluciones - área separada, identificación, disposición final

### TÍTULO V - SANEAMIENTO (Arts. 29-33)
- Art. 29: Plan de saneamiento - POES documentados, implementados
- Art. 30: Limpieza y desinfección - frecuencia, productos autorizados, concentraciones
- Art. 31: Control de plagas - programa integrado, barreras físicas, químicas
- Art. 32: Abastecimiento de agua - potabilidad, cloración, análisis periódicos
- Art. 33: Manejo de residuos - clasificación, almacenamiento, disposición final

### TÍTULO VI - CONTROL DE CALIDAD (Arts. 34-38)
- Art. 34: Programa de control de calidad - documentado, implementado
- Art. 35: Muestreo y análisis - microbiológicos, fisicoquímicos, plan de muestreo
- Art. 36: Trazabilidad - sistema de loteo, registro completo
- Art. 37: Quejas y reclamos - sistema documentado de atención
- Art. 38: Retiro del mercado - procedimiento documentado

### TÍTULO VII - TRANSPORTE (Arts. 39-43)
- Art. 39: Vehículos - condiciones sanitarias, material lavable
- Art. 40: Temperatura controlada en transporte si aplica
- Art. 41: Recipientes - aptos para alimentos, tapas herméticas
- Art. 42: Limpieza de vehículos - frecuencia, registro
- Art. 43: Carga y descarga - condiciones higiénicas

## FORMATO DE RESPUESTA (JSON ESTRICTO)
Devuelve ÚNICAMENTE un JSON válido, SIN markdown, SIN etiquetas \`\`\`:

{
  "score": <0-100>,
  "status": "<CONFORME | RIESGO MODERADO | INCUMPLIMIENTO CRÍTICO>",
  "findings": [
    {
      "art": "<Art. X, num Y>",
      "topic": "<nombre corto, ej: Pisos - material>",
      "cat": "<Infraestructura | Equipos | Personal | Procesos | Saneamiento | Calidad | Transporte>",
      "ok": <true | false>,
      "priority": "<Crítica | Alta | Media>",
      "observation": "<descripción detallada basada en EVIDENCIA VISUAL de las imágenes>"
    }
  ],
  "recommendations": [
    {
      "topic": "<nombre corto>",
      "priority": "<Crítica | Alta | Media>",
      "action": "<acción correctiva concreta y medible>",
      "detail": "<explicación técnica detallada, incluyendo valores numéricos o referencias normativas>"
    }
  ],
  "images_analyzed": <número de imágenes recibidas>
}

## REQUISITOS OBLIGATORIOS
1. Genera MÍNIMO 15 hallazgos en findings (ideal 18-25)
2. Si recibiste imágenes, la mayoría de los hallazgos deben basarse en EVIDENCIA VISUAL
3. Los findings con ok=false DEBEN tener su recomendación correspondiente en recommendations
4. El score debe reflejar proporcionalmente el número de hallazgos ok=true / total
5. Sé objetivo y riguroso. No seas demasiado indulgente ni demasiado severo
6. status: CONFORME ≥80%, RIESGO MODERADO 50-79%, INCUMPLIMIENTO CRÍTICO <50%
7. Las prioridades: Crítica = riesgo sanitario directo (enfermedad), Alta = riesgo potencial, Media = mejora continua
`;


      const parts = [{ text: PROMPT }];

      if (imagen) {
        const mimeMatch = imagen.match(/^data:(image\/\w+);base64,/);
        if (mimeMatch) {
          parts.push({
            inlineData: {
              mimeType: mimeMatch[1],
              data: imagen.replace(/^data:image\/\w+;base64,/, ''),
            },
          });
        }
      }

      const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
      let text = result.response.text();
      text = text.replace(/```json\s*/gi, '').replace(/```\s*$/gi, '').trim();
      const data = JSON.parse(text);
      if (email || whatsapp) {
        try {
          const stmtInsert = db.prepare('INSERT OR IGNORE INTO usuarios_evaluados (email, whatsapp, suscrito) VALUES (?, ?, 0)');
          stmtInsert.run(email || '', whatsapp || '');
        } catch (dbErr) {
          console.warn('[db] Error al registrar usuario:', dbErr.message);
        }
      }
      return res.json(data);
    } catch (geminiErr) {
      const msg = geminiErr.message || '';
      const isQuota = msg.includes('429') || msg.includes('quota') || msg.includes('Quota');
      const isAuth = msg.includes('API key') || msg.includes('not found') || msg.includes('invalid');

      console.warn(`[gemini] ${isQuota ? 'Cuota excedida' : isAuth ? 'Error de autenticación' : 'Error'}: ${msg}`);

      /* Fallback local con datos educativos */
      const fallback = fallbackEvaluation({ nombre, empresa, sector });
      fallback._note = isQuota
        ? 'Cuota de Gemini excedida. Mostrando evaluación de referencia.'
        : isAuth
          ? 'API key inválida. Mostrando evaluación de referencia.'
          : 'Gemini no disponible. Mostrando evaluación de referencia.';
      if (email || whatsapp) {
        try {
          const stmtInsert = db.prepare('INSERT OR IGNORE INTO usuarios_evaluados (email, whatsapp, suscrito) VALUES (?, ?, 0)');
          stmtInsert.run(email || '', whatsapp || '');
        } catch (dbErr) {
          console.warn('[db] Error al registrar usuario en fallback:', dbErr.message);
        }
      }
      return res.json(fallback);
    }
  } catch (err) {
    console.error('[gemini] Error fatal:', err.message);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

module.exports = router;
