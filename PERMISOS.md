# SF Community: permisos de administrador y colaboradores

Esta rama es una propuesta pendiente de configurar y probar en Firebase. No desplegar en producción antes de comprobar las reglas efectivas de Realtime Database. La tienda Nexora no se modifica.

- El administrador conserva el espacio privado existente en `workspaces/$uid`.
- La cuenta invitada actual usa exclusivamente `assignedTasks/nexora`. No se solicita ni se inicializa el espacio completo. El administrador crea tareas asociadas a nombres de proyectos existentes, consulta su estado y las retira; el colaborador completa/reabre sus tareas.
- Las asignaciones nuevas son independientes de las actividades del proyecto: no se modifica todavía el porcentaje del proyecto al completarlas.
- Cada colaborador futuro debe recibir su propio nodo y regla de autorización; no reutilizar el nodo de Nexora.

## Activación
1. Exportar/copiar las reglas vigentes desde Firebase Console y hacer respaldo de los datos. Revisar que ninguna regla superior conceda acceso amplio (las autorizaciones de RTDB se heredan). 
2. Integrar las restricciones de `database.rules.example.json` en las reglas reales, conservando otras rutas necesarias. Sustituir los dos marcadores de correo por las cuentas verificadas desde la consola; no subir el archivo con correos reales al repositorio público. Confirmar que la validación de revision coincide con la base existente. No copiar las reglas de ejemplo sin revisar.
3. Usar emulador o Rules Playground para probar: propietario lee/escribe su workspace, colaborador no puede acceder a ningún workspace ni crear/borrar una tarea, editar el nombre del proyecto o texto de la tarea, leer la raíz o acceder sin autenticación; sí puede leer su lista y actualizar solo el campo booleano done de tareas existentes. Probar otro usuario y correo no verificado (denegados).
4. Con cuentas reales en perfiles de navegador separados, comprobar asignación, completar/reabrir, persistencia tras recarga y retirada de una tarea con la vista de Nexora abierta. Confirmar que el administrador conserva sus datos y que Finanzas/Empresas no se cargan para Nexora. 
5. Solo después de esas verificaciones, revisar y publicar la rama. 

No se han ejecutado estas pruebas contra Firebase desde este chat.
