# SF Community · Panel compartido

Stiven y Nexora entran por la misma página. Ambas cuentas deben tener el correo verificado. Para entrar se usa el correo completo o el nombre de usuario de Gmail. El alias anterior ya no se convierte en la dirección del dueño.

## Qué puede hacer cada cuenta

- **Stiven** administra los proyectos, las actividades y las tareas. En **Mis trabajos** ve sus propias tareas y el estado de los trabajos de Nexora. Desde **Asignar tareas** puede asignar, completar, reabrir y retirar trabajos.
- **Nexora** consulta el resumen, los proyectos con sus actividades y las tareas generales. En **Mis trabajos** puede filtrar sus asignaciones y completarlas. El resto del panel compartido es de solo lectura.
- Los trabajos completados desde esta versión indican la cuenta que los completó y la hora de Lima. Al reabrir se limpia la marca de finalización. Las tareas antiguas sin fecha mantienen su estado sin atribuirles una hora ficticia.

## Separación de datos

- El espacio completo de Stiven permanece en `workspaces/$uid`. El cliente de Nexora no lee esa ruta.
- Una vez vinculada la cuenta, al abrir el espacio de Stiven y tras cada guardado se publica un resumen en `sharedPanels/nexora`. Contiene proyectos, categorías, actividades y tareas con sus estados. El servidor comprueba que la revisión coincida con la actual. Las finanzas, enlaces, credenciales, contactos y datos del perfil quedan fuera del resumen. Solo las dos cuentas verificadas pueden leerlo.
- Los trabajos siguen en `taskAssignments/$member/$task`. La clave del miembro es el correo con comas en lugar de puntos. Las asignaciones incluyen el identificador del proyecto en la clave y se combinan con sus actividades para calcular el porcentaje de avance. El avance general mide el número de proyectos y tareas generales completados respecto del total. Cada actividad cuenta una sola vez.
- El colaborador puede cambiar el estado de una tarea suya existente a completada. La fecha de finalización utiliza la hora del servidor. El administrador conserva el control de la asignación.

## Pruebas

GitHub Actions ejecuta las pruebas del cálculo, el emulador de Realtime Database con cuentas ficticias y las pruebas de interfaz en Chrome con datos simulados. La plantilla de reglas contiene marcadores de correo para las pruebas. Los correos reales se configuran en Firebase.
