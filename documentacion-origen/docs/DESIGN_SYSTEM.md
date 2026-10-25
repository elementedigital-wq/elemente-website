# Sistema de diseño digital

## Autoridad y discrepancias del deck

El PDF contiene dos sistemas relacionados: las páginas 4–5 indican #004E8C, #00E5D1 y Poppins; la página 14 prescribe para web #003F83, #00E5E3, #F2F4F8, #141414 e Inter. Se priorizó la sección específica web para interfaz y se retuvieron los colores generales como tokens de identidad. Inter compone títulos y cuerpo; Poppins Medium se usa en overlines. Las superficies oscuras se derivan de la dirección de arte. La tinta #0F172A proviene de la paleta general.

Algunas láminas muestran el slogan antiguo “Marketing Visual”. Los dos PNG suministrados y el contenido del sitio prevalecen: “Marketing Visual Inteligente”. Los logos oficiales no se redibujaron; el script queda exclusivamente en el logotipo.

## Composición

Retícula máxima 1440 px, márgenes fluidos de 4.5vw, secciones alternadas claras y oscuras, titulares Inter Medium, espacios amplios y reglas finas. Home con lente óptica del deck; mirada corporativa en el manifiesto; imágenes protagonistas en exploraciones y micrositios.

- H1: 48–108 px aproximadamente, ajustado por plantilla y viewport.
- H2: 38–75 px; cuerpo 16 px; introducciones 18–24 px.
- Header blanco con logo claro. Menú, footer y superficies oscuras con variante oscura.
- Iconos: outline 24×24, trazo 1.5, uniones redondas, color contextual.
- Botón principal turquesa con texto oscuro; secundario outline; botones sobre claro en azul.
- Foco visible, objetivos táctiles, textos de estado y respeto a movimiento reducido.

## Responsive

Puntos de recomposición: 1190, 900 y 600 px. Menú completo en todos los tamaños; servicios mantienen descripción; tarjetas y formulario pasan a una columna. Micrositios cambian proporción de imagen en móvil. El comportamiento visual requiere revisión final en navegador.

## Movimiento

IntersectionObserver de una sola aparición por elemento. Transiciones de imágenes con transform. Indicador de lectura con requestAnimationFrame y listener pasivo. Transiciones nativas entre páginas donde el navegador las soporte. Sin scroll hijacking, cursor artificial, WebGL o librerías de animación externas. El contenido es legible sin JavaScript; los filtros aparecen solo al estar operativos.
