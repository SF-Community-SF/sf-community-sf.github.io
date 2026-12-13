import {test} from 'node:test';
import assert from 'node:assert/strict';
import {indexAssignments, projectStatus} from '../assignment-progress.js';

const projects = [
  {id:1, name:'Uno', steps:[{name:'Privada',done:true}]},
  {id:2, name:'Uno'},
  {id:3, name:'Tres', done:true}
];
const task = {projectId:'1',project:'Uno', task:'Revisar', done:false};
const status = (entries,project = projects[0]) => projectStatus(project,indexAssignments(projects,entries));

test('Asignar, completar, reabrir y retirar conservan las actividades privadas', () => {
  const original = JSON.stringify(projects);
  for (const [entries,pct] of [[[],100],[[['a',task]],50],[[['a',{...task,done:true}]],100],[[['a',task]],50],[[],100]]) {
    assert.equal(status(entries).pct,pct);
  }
  assert.equal(JSON.stringify(projects),original);
});
test('Los proyectos homónimos tienen avances independientes', () => {
  assert.equal(status([['a',task]],projects[1]).total,0);
  assert.equal(status([['a',task],['b',task]]).pct,33);
  assert.equal(status([['a',{...task,project:'Nombre anterior'}]]).total,2);
});
test('Solo se vincula una tarea antigua si su nombre de proyecto es único', () => {
  const old = {task:'Anterior',project:'Uno',done:false};
  assert.equal(status([['a',old]]).total,1);
  assert.equal(status([['a',{...old,project:'Tres'}]],projects[2]).pct,0);
  assert.equal(status([['a',{...task,projectId:'99'}]]).total,1);
});
test('Sin actividades se respeta el estado manual', () => {
  assert.equal(status([],projects[2]).pct,100);
  assert.equal(status([],projects[1]).known,false);
});
