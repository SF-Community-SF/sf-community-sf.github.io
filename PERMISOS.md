# SF Community · Permisos y avance

Stiven entra con su alias o su correo verificado. Abre **Asignar tareas**, elige el proyecto y escribe una actividad para Nexora. Con **Quitar** se retira la actividad compartida y se recalcula el avance. Las actividades privadas se mantienen.

Nexora entra con su correo verificado o con el usuario que precede a la arroba. Solo ve **Mis tareas**, el proyecto de cada tarea y su estado. Puede completar y reabrir actividades. El cliente de Nexora no lee el espacio privado ni carga los módulos de empresas o ventas.

## Datos y cálculo

- El espacio privado conserva el formato de `workspaces/$uid`, con `revision` y `payload`. Se comprueba el incremento de la revisión en cada escritura.
- Las tareas compartidas están en `assignedTasks/nexora/$taskId`. Cada una contiene `projectId`, `project`, `task` y `done`. Solo Stiven crea o elimina tareas. Nexora puede cambiar el booleano `done` de una tarea existente.
- La portada y la ficha calculan el porcentaje de actividades completadas sobre el total de actividades privadas y compartidas del proyecto. Cada actividad cuenta una vez. Las tareas personales quedan fuera de ese cálculo. Sin actividades se conserva el estado manual del proyecto.
- Las tareas anteriores sin identificador se vinculan solo cuando existe un proyecto con ese nombre y es único. Si hay ambigüedad, Stiven puede reasignarlas desde el gestor y retirar la entrada anterior.
- Si la consulta falla, se indica que el avance es parcial. No se guardan copias de las asignaciones en el espacio privado.

## Verificación y activación

Las pruebas de GitHub Actions usan datos ficticios. El flujo de la rama ejecuta pruebas de cálculo, el emulador oficial de Realtime Database y Chrome con Firebase simulado. La prueba de interfaz comprueba las dos vistas y la actualización entre ventanas. La de reglas comprueba accesos permitidos y denegados por separado.

Antes de activar, revisar las reglas efectivas del proyecto Firebase de SF Community y conservar una copia para revertir cambios. Integrar la plantilla `database.rules.example.json` respetando otras rutas y comprobando que las reglas superiores no concedan acceso amplio. Sustituir ambos marcadores de correo solo en la consola privada. No publicar direcciones reales en este repositorio.

Comprobar las reglas con las identidades verificadas y revisar en dos sesiones la asignación, el cambio de estado, la recarga y la retirada de una tarea de prueba. No se requiere cambiar la tienda ni migrar datos.
