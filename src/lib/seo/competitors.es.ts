/**
 * Spanish copy for the /vs/[competitor] pages, picked by competitorsFor() /
 * getCompetitorFor() in ./competitors.fr. Same shape as COMPETITORS
 * (lib/seo/competitors); slugs, flags and source URLs stay in the English data.
 * Translated faithfully: no claim is added, dropped or strengthened, and every
 * figure matches the English, in U.S. format ("$1,200").
 * `nameOf` is the name after "de" ("de MERX", "del statu quo").
 */
import type { CompetitorCopy } from "./competitors.fr";

const PRICE = "$249 CAD al año (tarifa fija)";

export const COMPETITORS_ES: Record<string, CompetitorCopy> = {
  merx: {
    nameOf: "de MERX",
    seoTitle: "Precios de MERX (2026) y una alternativa más económica para contratistas de construcción",
    seoDescription:
      "MERX Premium cuesta de $50 a $167 al mes, con facturación anual ($600 a $2,004 al año). Qué cubre cada plan, y una opción de $249 al año si solo presenta ofertas para trabajos de edificios y propiedades.",
    priceTable: [
      { plan: "Basic", covers: "Solicitudes de las agencias miembros participantes", price: "Gratis", perYear: "$0" },
      { plan: "Premium Local", covers: "Una provincia (territorios incluidos)", price: "$50 al mes, con facturación anual", perYear: "$600" },
      { plan: "Premium Regional", covers: "Una región", price: "$100 al mes, con facturación anual", perYear: "$1,200" },
      { plan: "Premium National", covers: "Todo Canadá", price: "$167 al mes, con facturación anual", perYear: "$2,004" },
    ],
    priceSource: {
      checked: "24 de septiembre de 2026",
      note: "En CAD, antes de impuestos. MERX indica que la facturación anual ahorra un 50% frente a la mensual. Las oportunidades de construcción privada son una suscripción aparte (por ejemplo, Ontario a $113.17 al mes, con facturación anual).",
    },
    tagline: "El mayor agregador de licitaciones públicas de Canadá.",
    whatItIs:
      "MERX reúne en un solo flujo las licitaciones federales, provinciales, municipales y del sector MASH (además de algunos proyectos de construcción privada), que se venden por provincia, por región o para todo Canadá. Ofrece la presentación electrónica de ofertas para los compradores que publican en la plataforma.",
    whoFor: "Proveedores que presentan ofertas en licitaciones públicas de todos los sectores, en muchas provincias.",
    pricing:
      "Basic es gratis; Premium cuesta $50 (una provincia), $100 (una región) o $167 (todo Canadá) al mes, con facturación anual",
    strengths: [
      "La mayor base de datos de licitaciones de Canadá, de todos los sectores",
      "Todas las provincias y territorios, bilingüe (inglés y francés)",
      "Presentación electrónica de ofertas para los compradores que publican en MERX",
    ],
    weaknesses: [
      "Paga por todos los sectores aunque solo presente ofertas para trabajos de edificios y propiedades",
      "Una cobertura más amplia cuesta más: los planes regional y nacional son solo anuales",
      "Su página pública de precios no menciona RFP privadas de administradores de propiedades ni un directorio de empresas",
    ],
    angle:
      "MERX vende todo el flujo de licitaciones de Canadá. Si solo presenta ofertas para trabajos de edificios y propiedades, PMRFP reúne las licitaciones que importan (fuentes públicas oficiales como la Ciudad de Toronto, el SEAO de Quebec y Yukon) en un solo lugar, donde los administradores de propiedades también pueden publicar RFP privadas gratis, con alertas diarias por $249 al año.",
    rows: [
      { feature: "Precio", pmrfp: `${PRICE}, o $29 al mes`, them: "Basic gratis; Premium de $50 a $167 al mes con facturación anual ($600 a $2,004 al año)" },
      { feature: "Licitaciones públicas", pmrfp: "Ciudad de Toronto, SEAO de Quebec, Yukon", them: "Federales, provinciales, municipales, MASH: todos los sectores" },
      { feature: "RFP privadas de administradores de propiedades", pmrfp: "Sí, los administradores publican gratis", them: "No se menciona en su página pública de precios" },
      { feature: "Filtrado para oficios de edificios y propiedades", pmrfp: "Sí", them: "Usted filtra por categoría" },
      { feature: "Quién ganó los contratos anteriores, y por cuánto", pmrfp: "Sí, gratis", them: "Avisos de adjudicación, cuando el comprador los publica" },
      { feature: "Perfil de empresa en un directorio público", pmrfp: "Sí", them: "No se menciona en su página pública de precios" },
      { feature: "Presentar ofertas en la plataforma", pmrfp: "No: usted presenta su oferta en el portal del emisor", them: "Sí, para las licitaciones alojadas en MERX" },
    ],
    faqs: [
      { q: "¿Cuánto cuesta MERX?", a: "Según la página de precios de MERX (consultada el 24 de septiembre de 2026), Basic es gratis y Premium se vende según la cobertura, con facturación anual: Local (una provincia) $50 al mes, Regional $100 al mes, National $167 al mes. Eso equivale a $600, $1,200 o $2,004 al año, en CAD antes de impuestos. MERX indica que la facturación anual ahorra un 50% frente al pago mensual. PMRFP Trade Pro cuesta $249 CAD al año, o $29 al mes." },
      { q: "¿Cuánto cuesta MERX para Ontario?", a: "Ontario por sí solo corresponde al plan Premium Local: $50 al mes con facturación anual, $600 al año antes de impuestos (consultado el 24 de septiembre de 2026). Las oportunidades de construcción privada de MERX son una suscripción aparte; el plan de Ontario cuesta $113.17 al mes, con facturación anual." },
      { q: "¿MERX es gratis?", a: "La cuenta Basic gratuita de MERX da acceso a las solicitudes de las agencias miembros participantes. La descarga ilimitada de documentos y la presentación electrónica de ofertas forman parte de Premium (su página de precios, consultada el 6 de diciembre de 2026)." },
      { q: "¿Hay una alternativa más económica que MERX?", a: "Si solo presenta ofertas para trabajos de edificios, mantenimiento y propiedades, sí. PMRFP reúne licitaciones públicas de fuentes públicas oficiales como la Ciudad de Toronto, el SEAO de Quebec y Yukon, permite a los administradores de propiedades publicar RFP privadas gratis y le envía un correo el mismo día en que se publica una que le corresponde, por $249 CAD al año. Si presenta ofertas en todos los sectores y provincias, la cobertura más amplia de MERX vale lo que cuesta." },
      { q: "¿PMRFP tiene licitaciones gubernamentales?", a: "Sí. Cada mañana PMRFP importa las licitaciones abiertas de edificios y propiedades de fuentes públicas oficiales como la Ciudad de Toronto, el SEAO de Quebec y el Gobierno de Yukon, bajo sus licencias de datos abiertos. Usted sigue presentando su oferta en el portal del propio emisor." },
      { q: "¿Puedo usar ambos?", a: "Muchos contratistas lo hacen. MERX para la cobertura más amplia del sector público; PMRFP para las RFP privadas que los administradores de propiedades pueden publicar gratis, las licitaciones de edificios filtradas, los adjudicatarios de contratos anteriores y un perfil en el directorio que hace que lo encuentren." },
    ],
  },
  vendorpm: {
    nameOf: "de VendorPM",
    tagline: "Gestión de proveedores creada en Toronto para administradores de propiedades.",
    whatItIs:
      "VendorPM es una plataforma de gestión del ciclo de vida y del cumplimiento de proveedores que usan administradores de propiedades en decenas de miles de edificios para encontrar, incorporar y dar seguimiento a sus proveedores.",
    whoFor: "Empresas de administración de propiedades medianas y grandes que gestionan el cumplimiento de sus proveedores a gran escala.",
    pricing: "Empresarial / a medida (los proveedores pagan niveles de membresía)",
    strengths: [
      "Creado en Canadá y enfocado en propiedades comerciales",
      "Sólido seguimiento del cumplimiento y los seguros",
      "Amplia red de edificios",
    ],
    weaknesses: [
      "Orientado a los flujos de trabajo de las grandes administradoras y al cumplimiento de proveedores, no a descubrir RFP abiertas",
      "Los precios de membresía para proveedores son más altos y menos transparentes",
      "Un directorio público menos visible en los buscadores para ganar trabajo nuevo",
    ],
    angle:
      "VendorPM es una gran herramienta de cumplimiento para las grandes administradoras de propiedades. PMRFP es una puerta de entrada más económica y centrada en el descubrimiento (un directorio público más un tablero de RFP abiertas), hecha para que los contratistas sean encontrados y ganen nuevo trabajo comercial, no solo para gestionar el papeleo de los edificios que ya atienden.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "A medida / más alto" },
      { feature: "Función principal", pmrfp: "Descubrimiento + RFP abiertas", them: "Cumplimiento / ciclo de vida de proveedores" },
      { feature: "Directorio público, optimizado para buscadores", pmrfp: "Sí", them: "Limitado" },
      { feature: "Tablero de RFP abiertas", pmrfp: "Sí", them: "Por invitación" },
      { feature: "Enfoque en propiedades comerciales", pmrfp: "Sí", them: "Sí" },
    ],
    faqs: [
      { q: "¿En qué se diferencia PMRFP de VendorPM?", a: "VendorPM es principalmente una herramienta de cumplimiento y gestión de proveedores para grandes administradores de propiedades. PMRFP se centra en el descubrimiento: un directorio público donde los contratistas aparecen gratis y se dan a conocer, y un tablero de RFP abiertas. Trade Pro, con las RFP completas, cuesta $249 al año, tarifa fija." },
      { q: "Ya estoy en VendorPM. ¿Por qué agregar PMRFP?", a: "Hacen trabajos distintos. VendorPM lo mantiene en regla en los edificios que ya lo contratan; PMRFP hace que lo descubran los que todavía no, con un directorio público y un tablero de RFP abiertas. Muchos contratistas usan ambos: VendorPM para las cuentas existentes y PMRFP para ganar nuevas." },
    ],
  },
  "bidnet-direct": {
    nameOf: "de BidNet Direct",
    tagline: "Agregador norteamericano de licitaciones del sector público.",
    whatItIs:
      "BidNet Direct reúne licitaciones gubernamentales de EE. UU. y Canadá, con un módulo de licitaciones públicas canadienses y un sistema de alertas.",
    whoFor: "Proveedores que buscan contratos gubernamentales municipales y provinciales.",
    pricing: "Planes de EE. UU.: US$599 (1 estado), US$1,199 (3 estados) o US$1,999 (todos los estados) al año; sin plan público para Canadá (consultado el 6 de diciembre de 2026)",
    strengths: ["Cubre miles de organismos públicos", "Buen sistema de alertas", "Gratis para los compradores"],
    weaknesses: [
      "Centrado en EE. UU., con un módulo canadiense que parece un complemento",
      "El marketing para proveedores es un complemento de pago (Advertising Profile, US$249 al año)",
      "Sin enfoque en propiedades comerciales privadas",
    ],
    angle:
      "BidNet es una herramienta de licitaciones gubernamentales pensada primero para EE. UU. PMRFP es canadiense: licitaciones de edificios y propiedades de fuentes públicas oficiales como Toronto, Quebec y Yukon, y un lugar donde los administradores de propiedades, que nunca publican en portales gubernamentales, pueden publicar RFP privadas gratis.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "US$599 a US$1,999 al año para estados de EE. UU.; sin plan público para Canadá" },
      { feature: "Enfoque", pmrfp: "Trabajos de edificios y propiedades en Canadá: licitaciones públicas, más las RFP privadas que los administradores pueden publicar", them: "Licitaciones gubernamentales" },
      { feature: "Directorio de proveedores", pmrfp: "Sí, perfil gratuito", them: "Advertising Profile de pago, US$249 al año" },
      { feature: "Nativo de Canadá", pmrfp: "Sí", them: "Principalmente EE. UU." },
    ],
    faqs: [
      { q: "¿PMRFP tiene licitaciones gubernamentales?", a: "Sí, para trabajos de edificios y propiedades: cada mañana PMRFP importa licitaciones abiertas de fuentes públicas oficiales como la Ciudad de Toronto, el SEAO de Quebec y Yukon, y donde los administradores de propiedades también pueden publicar RFP privadas gratis. BidNet cubre muchos más organismos de EE. UU." },
    ],
  },
  biddingo: {
    nameOf: "de Biddingo",
    tagline: "Plataforma canadiense de licitaciones del sector MASH.",
    whatItIs:
      "Biddingo es una plataforma creada en Canadá para las compras de municipios, juntas escolares y hospitales, con una sólida cobertura en Ontario.",
    whoFor: "Proveedores que presentan ofertas en licitaciones públicas canadienses o del sector MASH.",
    pricing: "Suscripción anual de $250 al año, o $30 por licitación más cargos por documentos (la página no indica la moneda; consultado el 6 de diciembre de 2026)",
    strengths: ["Plataforma verdaderamente canadiense", "Sólida cobertura del sector MASH en Ontario", "Prueba de 30 días (solo anuncios y alertas)"],
    weaknesses: [
      "Inclinado al gobierno y al sector MASH, no a las propiedades comerciales",
      "Los compradores pueden agregar cargos por documentos además de la suscripción",
      "Pocas oportunidades del sector privado",
    ],
    angle:
      "Biddingo atiende al sector público. PMRFP atiende al mercado privado de propiedades comerciales: los administradores de propiedades pueden publicar RFP privadas gratis, y su empresa obtiene un perfil gratuito en el directorio.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "$250 al año, o $30 por licitación más cargos por documentos" },
      { feature: "Enfoque", pmrfp: "Propiedades comerciales privadas", them: "MASH / sector público" },
      { feature: "Directorio de proveedores", pmrfp: "Sí, perfil gratuito", them: "Los servicios de directorio figuran en su página de precios" },
      { feature: "Nativo de Canadá", pmrfp: "Sí", them: "Sí" },
    ],
    faqs: [
      { q: "¿Cómo se compara PMRFP con Biddingo en precio?", a: "Cuestan más o menos lo mismo. La página de precios de Biddingo (consultada el 6 de diciembre de 2026) indica una suscripción anual de $250 al año, sin indicar la moneda, o $30 por licitación más cargos por documentos. PMRFP Trade Pro cuesta $249 CAD al año. La diferencia es el enfoque: PMRFP también permite a los administradores de propiedades publicar RFP privadas gratis, y ofrece el historial público de contratos adjudicados (gratis) y un perfil gratuito en el directorio, mientras que Biddingo está pensado en torno a las licitaciones del sector público." },
    ],
  },
  constructconnect: {
    nameOf: "de ConstructConnect",
    tagline: "Datos de proyectos de construcción y la lista de licitaciones del Daily Commercial News.",
    whatItIs:
      "ConstructConnect es dueño del Daily Commercial News (DCN). En octubre de 2026, su lista canadiense de licitaciones mostraba 1,924 licitaciones con ocho filtros, incluidos tipo de trabajo (nuevo, alteración, servicio/mantenimiento/suministro) y tipo de edificio. También tiene una lista de proyectos planificados, un Construction Directory y un Top 10 diario gratuito. Las licitaciones del sector público se pueden ver gratis; indica que las del sector privado son solo para suscriptores de pago, y los documentos, oferentes y tenedores de planos están tras un formulario de ventas.",
    whoFor: "Contratistas, oficios y proveedores que siguen proyectos de construcción desde la planificación hasta la licitación, en obra nueva, alteraciones y servicios.",
    pricing:
      "Canadá: sin precio público (formulario de ventas). Los planes de EE. UU. sí son públicos: Starter US$129 al mes por mercado, Professional desde US$199 al mes por mercado por usuario, Premium desde US$10,000 al año",
    priceTable: [
      { plan: "Starter (EE. UU.)", covers: "Un mercado", price: "US$129 al mes, o US$117 al mes con facturación anual", perYear: "US$1,548 (12 meses, facturado mensualmente); US$1,404 con facturación anual" },
      { plan: "Professional (EE. UU.)", covers: "Un mercado, por usuario", price: "desde US$199 al mes", perYear: "desde US$2,388 (12 meses)" },
      { plan: "Premium (EE. UU.)", covers: "Equipos grandes", price: "desde US$10,000 al año", perYear: "desde US$10,000" },
    ],
    priceSource: {
      checked: "6 de diciembre de 2026",
      note: "Estos son los planes de ConstructConnect en EE. UU. Su servicio canadiense de licitaciones (Daily Commercial News) no muestra precio público, solo un formulario de ventas. Los precios de EE. UU. se volvieron a leer el 6 de diciembre de 2026; la lista de licitaciones, los proyectos planificados, el Top 10 y el directorio de canada.constructconnect.com/dcn se revisaron por última vez el 22 de octubre de 2026.",
    },
    strengths: [
      "Una gran lista canadiense de licitaciones (1,924 en octubre de 2026) con ocho filtros, incluidos tipo de trabajo y tipo de edificio",
      "Dirección, teléfono y sitio web del dueño en las páginas de licitación",
      "Una lista de proyectos planificados con etapa, mes de inicio y valor",
      "Un Top 10 diario gratuito, un Construction Directory y la cobertura del Daily Commercial News",
    ],
    weaknesses: [
      "Sin precio público para el servicio canadiense de licitaciones: documentos, oferentes y tenedores de planos están tras un formulario de ventas",
      "Indica que las licitaciones del sector privado son solo para suscriptores de pago",
      "Sus páginas públicas no muestran historial de adjudicaciones ni referencias de precios por oficio",
      "Sin página por comprador público (una licitación muestra una línea del dueño); PMRFP tiene 597 páginas de compradores públicos de Ontario en octubre de 2026",
      "Interfaz en inglés en cada página revisada en octubre de 2026; PMRFP funciona en inglés, francés y español",
    ],
    angle:
      "ConstructConnect es un servicio amplio de información de construcción: una gran lista de licitaciones, un pipeline de proyectos en planificación y un directorio. PMRFP es más acotado: licitaciones de edificios y propiedades de compradores públicos, publicación gratuita de solicitudes de propuestas de administradores de propiedades, historial de adjudicaciones y rangos de precios para su oficio, con precios públicos. Ambos cubren obra nueva, alteraciones y mantenimiento. A octubre de 2026.",
    rows: [
      { feature: "Precio", pmrfp: "Trade Pro $29 CAD al mes o $249 CAD al año; licitaciones públicas gratis", them: "Canadá: sin precio público (formulario de ventas). EE. UU.: desde US$129 al mes por mercado" },
      { feature: "Licitaciones del sector público", pmrfp: "Gratis para ver", them: "Gratis para ver" },
      { feature: "Trabajo del sector privado", pmrfp: "Las solicitudes de propuestas de administradores se ven y se publican gratis. Ninguna está abierta ahora (oct. 2026)", them: "Solo suscriptores de pago (según sus palabras)" },
      { feature: "Filtros de la lista", pmrfp: "Oficio, lugar, tipo de comprador, plazo de cierre; valor cuando se indica", them: "Ocho, incluidos tipo de trabajo, tipo de edificio y rango de valor" },
      { feature: "Contacto del dueño en una licitación", pmrfp: "Sitio web, página de licitaciones, correo de compras y teléfono del comprador cuando los tenemos (gratis); la persona nombrada en el aviso está en Trade Pro", them: "Dirección, teléfono y sitio web del dueño en la página" },
      { feature: "Documentos, tenedores de planos, oferentes", pmrfp: "No se alojan: enlazamos a la página oficial del comprador", them: "De pago, solo lectura" },
      { feature: "Historial de adjudicaciones y rangos de precios", pmrfp: "Avisos de adjudicación con ganador y monto cuando se publican; rangos por oficio y provincia", them: "No aparecen en sus páginas públicas" },
      { feature: "Directorio de empresas", pmrfp: "Sí", them: "Sí (Construction Directory)" },
      { feature: "Lista de proyectos planificados", pmrfp: "Todavía no", them: "Sí" },
      { feature: "Idiomas", pmrfp: "Inglés, francés, español", them: "Inglés (cada página revisada)" },
    ],
    faqs: [
      { q: "¿ConstructConnect es solo para obra nueva?", a: "No. A octubre de 2026, su lista canadiense de licitaciones tiene un filtro \"Service, Maintenance & Supply\" y muchos avisos llevan la marca \"SMS:\". Cubre obra nueva, alteraciones y servicios." },
      { q: "¿ConstructConnect tiene un directorio de empresas?", a: "Sí. El sitio del Daily Commercial News tiene un Construction Directory (revisado en octubre de 2026)." },
      { q: "¿PMRFP ofrece trabajo del sector privado gratis?", a: "Las solicitudes de propuestas de administradores de propiedades se ven gratis y ellos las publican gratis. Ninguna está abierta ahora (octubre de 2026), así que lo disponible hoy son las licitaciones públicas. Es una diferencia de precio, no una afirmación sobre volumen." },
      { q: "¿Cuál debería elegir un contratista pequeño?", a: "Revise las listas gratuitas de ambos y vea cuál muestra el trabajo en el que usted ofrece. El precio canadiense de ConstructConnect se obtiene por formulario de ventas; el de PMRFP es público." },
    ],
  },
  dodge: {
    nameOf: "de Dodge Construction Network",
    tagline: "Información de construcción de EE. UU. para grandes empresas.",
    whatItIs:
      "Dodge sigue más de 700,000 proyectos al año para grandes contratistas generales, proveedores y subcontratistas que buscan oportunidades de preconstrucción.",
    whoFor: "Grandes empresas con presupuestos corporativos que buscan oportunidades de obra nueva.",
    pricing: "Solo por cotización; sin precio público (revisado el 6 de diciembre de 2026)",
    strengths: ["Enorme base de datos de proyectos", "Información detallada", "Sólida cobertura en EE. UU."],
    weaknesses: [
      "Se vende solo por cotización; sin precio público, así que no se puede comparar antes de una llamada de ventas",
      "Centrado en EE. UU.; la cobertura de Canadá es secundaria",
      "Pensado para grandes empresas; sin directorio de proveedores descrito en sus páginas públicas",
    ],
    angle:
      "Dodge vende solo por cotización. PMRFP está hecho para el mercado canadiense de propiedades comerciales y publica su precio: $249 CAD al año.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Solo por cotización" },
      { feature: "Nativo de Canadá", pmrfp: "Sí", them: "Principalmente EE. UU." },
      { feature: "Accesible para contratistas pequeños", pmrfp: "Sí", them: "Precio por cotización tras una llamada de ventas" },
      { feature: "Directorio de proveedores", pmrfp: "Sí", them: "No se describe en sus páginas públicas" },
    ],
    faqs: [
      { q: "¿PMRFP es una alternativa a Dodge?", a: "Para los contratistas canadienses enfocados en trabajos de propiedades comerciales, PMRFP ofrece visibilidad en el directorio y RFP relevantes sin el precio corporativo de Dodge." },
    ],
  },
  trustedpros: {
    nameOf: "de TrustedPros",
    tagline: "Reseñas y clientes potenciales de contratistas residenciales en Canadá.",
    whatItIs:
      "TrustedPros es una plataforma canadiense de reseñas y clientes potenciales para contratistas, enfocada en los dueños de viviendas.",
    whoFor: "Dueños de viviendas que buscan contratistas.",
    pricing: "Suscripción + clientes potenciales (precios poco transparentes)",
    strengths: ["Nacido en Canadá", "Establecido desde 2004", "Perfiles y reseñas"],
    weaknesses: ["Solo residencial, nada comercial", "Calidad de los clientes potenciales cuestionada", "Precios poco claros"],
    angle:
      "TrustedPros es para renovaciones de viviendas. PMRFP es para propiedades comerciales: otro comprador, contratos más grandes y un estándar de credibilidad más alto.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Poco claro, basado en clientes potenciales" },
      { feature: "Mercado", pmrfp: "Propiedades comerciales", them: "Residencial" },
      { feature: "Acceso a RFP", pmrfp: "Sí", them: "No" },
      { feature: "Comprador", pmrfp: "Administradores de propiedades / propietarios de inmuebles", them: "Dueños de viviendas" },
    ],
    faqs: [
      { q: "¿PMRFP me enviará clientes potenciales residenciales?", a: "No. PMRFP es solo para propiedades comerciales: administradores de propiedades, constructores y propietarios de inmuebles, no dueños de viviendas." },
    ],
  },
  homestars: {
    nameOf: "de HomeStars",
    tagline: "La mayor plataforma de reseñas de contratistas residenciales de Canadá.",
    whatItIs:
      "HomeStars (parte de Angi/IAC) es la mayor plataforma canadiense de reseñas y referencias de contratistas residenciales.",
    whoFor: "Dueños de viviendas; los contratistas pagan por cliente potencial o por suscripción.",
    pricing: "Pago por cliente potencial (≈$15–$85+ CAD por cliente potencial) + niveles de suscripción",
    strengths: ["La mayor plataforma canadiense entre consumidores y contratistas", "Reseñas sólidas", "Cobertura nacional"],
    weaknesses: [
      "Estrictamente residencial: sin enfoque en propiedades comerciales",
      "El pago por cliente potencial encarece los costos en los oficios con mucha competencia",
      "Sin funciones de RFP",
    ],
    angle:
      "HomeStars es para renovaciones de cocinas. PMRFP es para contratos comerciales de mantenimiento y adecuación de interiores que a menudo valen de 5 a 10 veces más por trabajo, con una tarifa fija en lugar de cargos por cliente potencial.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Por cliente potencial, variable" },
      { feature: "Mercado", pmrfp: "Propiedades comerciales", them: "Residencial" },
      { feature: "Modelo de costo", pmrfp: "Anual fijo", them: "Pago por cliente potencial" },
      { feature: "Acceso a RFP", pmrfp: "Sí", them: "No" },
    ],
    faqs: [
      { q: "¿PMRFP es como HomeStars, pero para lo comercial?", a: "La idea es parecida (que lo descubran), pero PMRFP atiende a compradores de propiedades comerciales y agrega un tablero de RFP. La ficha es gratis, y Trade Pro cuesta $249 al año, tarifa fija, en lugar de cobrar por cliente potencial." },
    ],
  },
  angi: {
    nameOf: "de Angi",
    tagline: "Mercado de servicios para el hogar de EE. UU.",
    whatItIs:
      "Angi (antes Angie's List) es un mercado de servicios para el hogar de EE. UU., que opera en Canadá principalmente a través de HomeStars.",
    whoFor: "Dueños de viviendas.",
    pricing: "Por cliente potencial (≈$15–$100+ CAD), a menudo compartidos",
    strengths: ["Gran marca norteamericana", "Amplia cobertura de oficios"],
    weaknesses: [
      "Centrado en EE. UU. y en lo residencial",
      "Clientes potenciales compartidos: el mismo cliente potencial llega a varios contratistas",
      "Modelo de pago por cliente potencial que molesta a muchos contratistas",
    ],
    angle:
      "Angi le envía el mismo cliente potencial compartido que recibieron otros cuatro contratistas. PMRFP permite a los administradores de propiedades publicar RFP comerciales que usted responde directamente: usted compite por mérito y adecuación, no por quién devuelve la llamada más rápido.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Por cliente potencial, variable" },
      { feature: "Oportunidades", pmrfp: "Expresar interés en las RFP que publican los administradores", them: "Clientes potenciales compartidos" },
      { feature: "Mercado", pmrfp: "Propiedades comerciales", them: "Residencial" },
      { feature: "Nativo de Canadá", pmrfp: "Sí", them: "Principalmente EE. UU." },
    ],
    faqs: [
      { q: "¿Las oportunidades de PMRFP son exclusivas?", a: "Las RFP están abiertas a los miembros calificados, pero usted responde directamente con su propia propuesta: no es un cliente potencial compartido enviado a decenas de contratistas." },
    ],
  },
  planhub: {
    nameOf: "de PlanHub",
    tagline: "Plataforma de ofertas para construcción comercial en EE. UU.",
    whatItIs:
      "PlanHub es una plataforma de ofertas en la nube de EE. UU. que conecta a contratistas generales y subcontratistas en proyectos de construcción comercial.",
    whoFor: "Contratistas generales y subcontratistas de construcción comercial en EE. UU.",
    pricing: "Subcontratistas: perfil gratuito, o Premier desde $1,999 al año con radio de 50 millas ($2,349 con 100 millas, $3,299 con 200); precio Enterprise no indicado (la página no indica la moneda; consultado el 6 de diciembre de 2026)",
    strengths: ["Amplia base de datos de proyectos comerciales en EE. UU.", "Acceso gratuito para subcontratistas", "Interfaz moderna"],
    weaknesses: [
      "Principalmente el mercado de EE. UU.",
      "Enfoque en obra nueva, no en mantenimiento de propiedades",
      "Su página de precios no menciona Canadá",
    ],
    angle:
      "PlanHub es una herramienta de EE. UU. para ofertas de construcción en EE. UU. PMRFP está creado en Canadá para quienes operan propiedades comerciales canadienses y el trabajo recurrente que adjudican.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Perfil gratuito; Premier desde $1,999 al año (radio de 50 millas)" },
      { feature: "Cobertura en Canadá", pmrfp: "Canadá primero", them: "Principalmente EE. UU." },
      { feature: "Tipo de oportunidad", pmrfp: "RFP de propiedades existentes", them: "Ofertas de obra nueva" },
      { feature: "Directorio de proveedores", pmrfp: "Sí", them: "Perfil gratuito que recibe invitaciones de contratistas generales" },
    ],
    faqs: [
      { q: "¿PlanHub funciona en Canadá?", a: "Su cobertura se centra en EE. UU. Para trabajos de propiedades comerciales en Canadá, PMRFP está hecho a la medida." },
    ],
  },
  buildingconnected: {
    nameOf: "de BuildingConnected",
    tagline: "La red de ofertas de preconstrucción de Autodesk.",
    whatItIs:
      "BuildingConnected (propiedad de Autodesk) es una red de preconstrucción donde los contratistas generales gestionan invitaciones a ofertar y los subcontratistas reciben invitaciones. Su producto Bid Board Pro para subcontratistas también incluye una Plan Room con trabajos publicados por los contratistas generales.",
    whoFor: "Contratistas generales medianos y grandes y los subcontratistas que invitan, sobre todo en la construcción comercial de EE. UU.",
    pricing: "Solo por cotización; sin precio público (revisado en octubre de 2026)",
    strengths: ["Más de 1 millón de profesionales", "Integración con Autodesk", "Estándar de la industria en la construcción comercial de EE. UU."],
    weaknesses: [
      "Basado en las invitaciones de los contratistas generales y en una Plan Room de trabajos que ellos publican, no en RFP de administradores de propiedades",
      "Centrado en EE. UU.; Canadá es secundario",
      "Se vende solo por cotización; sin precio público",
    ],
    angle:
      "BuildingConnected conecta a los subcontratistas con trabajos mediante invitaciones de los contratistas generales y una Plan Room de trabajos que ellos publican. PMRFP le permite registrar su empresa en un directorio público y responder cuando los administradores de propiedades publiquen RFP privadas.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "Solo por cotización" },
      { feature: "Modelo de oportunidades", pmrfp: "Proactivo: usted responde a las RFP que publican los administradores", them: "Invitaciones de contratistas generales, más una Plan Room de trabajos que ellos publican" },
      { feature: "Cobertura en Canadá", pmrfp: "Canadá primero", them: "Principalmente EE. UU." },
      { feature: "Directorio de proveedores", pmrfp: "Sí", them: "Perfiles del Builders Network" },
    ],
    faqs: [
      { q: "¿Necesito una invitación para usar PMRFP?", a: "No. Usted registra su empresa y puede expresar interés en cualquier RFP que le convenga cuando un administrador de propiedades publique una, sin necesidad de invitación." },
    ],
  },
  "status-quo": {
    name: "el statu quo",
    nameOf: "del statu quo",
    tagline: "Recomendaciones, listas de proveedores preferidos y correo electrónico.",
    whatItIs:
      "Cómo se encuentran hoy la mayoría de los administradores de propiedades comerciales y los contratistas: el boca a boca, listas internas de proveedores, llamadas en frío y correo electrónico.",
    whoFor: "Todos los que aún no han encontrado un sistema mejor.",
    pricing: "Gratis en dinero, caro en tiempo y en oportunidades perdidas",
    strengths: ["Mucha confianza en las recomendaciones conocidas", "Sin suscripción", "Funciona para quienes ya están establecidos"],
    weaknesses: [
      "Si no está ya en una lista, es invisible",
      "Limitado por la geografía y poco transparente",
      "Sin referencia de precios competitivos ni proceso documentado",
    ],
    angle:
      "Si no está ya en la lista de proveedores preferidos de alguien, no existe. PMRFP crea una puerta de entrada para los contratistas que aún no tienen contactos, y ofrece a los administradores de propiedades una alternativa con búsqueda en lugar de su agenda de contactos.",
    rows: [
      { feature: "Precio anual", pmrfp: PRICE, them: "$0 (alto costo en tiempo)" },
      { feature: "Visibilidad para nuevos proveedores", pmrfp: "Sí", them: "No" },
      { feature: "Proceso competitivo de RFP", pmrfp: "Sí", them: "Poco común" },
      { feature: "Alcance en todo Canadá", pmrfp: "Sí", them: "Solo local" },
    ],
    faqs: [
      { q: "¿Por qué pagar si las recomendaciones funcionan?", a: "Las recomendaciones funcionan, hasta que se agotan. PMRFP es el segundo canal que mantiene llena su cartera de oportunidades cuando el boca a boca se calla, y abre puertas fuera de su red actual." },
    ],
  },
};
