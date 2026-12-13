# SF Community · Permisos y avance

Stiven entra con su alias o su correo verificado. Abre **Asignar tareas** y vincula una sola vez el correo de la cuenta invitada de Nexora. El correo se valida y se guarda en el espacio privado de Stiven. Elige un proyecto y escribe la actividad. Solo Stiven puede reabrirla. Con **Quitar** se retira la actividad compartida y se recalcula el avance. Las actividades privadas se mantienen.

Nexora entra con su correo verificado o con el usuario que precede a la arroba. Solo ve **Mis tareas**, el proyecto de cada tarea y su estado. Puede marcar las actividades como completadas. El cliente de Nexora no lee el espacio privado ni carga los módulos de empresas o ventas.

## Datos y cálculo

- El espacio privado conserva el formato de `workspaces/$uid`, con `revision` y `payload`. Se comprueba el incremento de la revisión en cada escritura.
- Las tareas compartidas están en `taskAssignments/$member/$task`. La clave del miembro es el correo con comas en lugar de puntos. La clave de cada actividad incluye el identificador del proyecto y una clave generada por Firebase. Cada actividad contiene únicamente `project`, `name` y `done`. Solo Stiven crea o elimina tareas. Nexora puede establecer `done` en `true` para una tarea existente.
- La portada y la ficha calculan el porcentaje de actividades completadas sobre el total de actividades privadas y compartidas del proyecto. Cada actividad cuenta una vez. Las tareas personales quedan fuera de ese cálculo. Sin actividades se conserva el estado manual del proyecto.
- Las tareas anteriores sin identificador se vinculan solo cuando existe un proyecto con ese nombre y es único. Si hay ambigüedad, Stiven puede reasignarlas desde el gestor y retirar la entrada anterior.
- Si la consulta falla, se indica que el avance es parcial. No se guardan copias de las asignaciones en el espacio privado.

## Verificación y activación

Las pruebas de GitHub Actions usan datos ficticios. El flujo de la rama ejecuta pruebas de cálculo, el emulador oficial de Realtime Database y Chrome con Firebase simulado. La prueba de interfaz comprueba las dos vistas y la actualización entre ventanas. La de reglas comprueba accesos permitidos y denegados por separado.

La plantilla de reglas reproduce las reglas de Realtime Database observadas en SF Community con un marcador para el correo del propietario. Es una referencia para las pruebas. La aplicación usa las reglas ya publicadas y no requiere desplegar la plantilla, migrar datos ni cambiar la tienda.
