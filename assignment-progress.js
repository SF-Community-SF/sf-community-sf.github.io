// Keep shared tasks separate from the private JSON payload, even when saving.
export function indexAssignments(projects, entries) {
  const byProject = new Map();
  for (const [id, task] of entries) {
    const matches = projects.filter(p => task.projectId == null
      ? p.name === task.project
      : String(p.id) === task.projectId);
    if (matches.length !== 1) continue;
    const key = String(matches[0].id);
    if (!byProject.has(key)) byProject.set(key, []);
    byProject.get(key).push({id, name: task.task, done: task.done});
  }
  return byProject;
}

export function projectStatus(project, assignments) {
  const steps = Array.isArray(project.steps) ? project.steps : [];
  const shared = assignments.get(String(project.id)) || [];
  const total = steps.length + shared.length;
  const n = steps.filter(s => s.done).length + shared.filter(s => s.done).length;
  const complete = total ? n === total : !!project.done;
  return {steps, shared, n, total, complete, known: !!total || complete,
    pct: total ? Math.round(100 * n / total) : complete ? 100 : 0};
}
