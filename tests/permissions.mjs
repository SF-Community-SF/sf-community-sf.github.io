import {readFileSync} from 'node:fs';
import {assertFails as deny, assertSucceeds as allow, initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {ref, get, set, remove, update} from 'firebase/database';

const owner = 'owner@example.test', member = 'member@example.test';
const rules = readFileSync(new URL('../database.rules.example.json', import.meta.url),'utf8')
  .replaceAll('OWNER_EMAIL_HERE',owner).replaceAll('NEXORA_EMAIL_HERE',member);
const env = await initializeTestEnvironment({
  projectId:'demo-sf-community',database:{host:'127.0.0.1',port:9000,rules}
});
try {
  await env.clearDatabase();
  const db = (uid,email,email_verified=true) => env.authenticatedContext(uid,{email,email_verified}).database();
  const admin = db('admin',owner), guest = db('guest',member);
  const privatePath = 'workspaces/admin', list = 'assignedTasks/nexora', item = list + '/one';
  const workspace = {revision:1,payload:'{}'};
  const task = {projectId:'1',project:'Proyecto',task:'Revisar',done:false};
  await allow(set(ref(admin,privatePath),workspace));
  await allow(get(ref(admin,privatePath)));
  await deny(set(ref(admin,privatePath),workspace));
  await allow(set(ref(admin,privatePath),{...workspace,revision:2}));
  await deny(remove(ref(admin,privatePath)));
  await deny(get(ref(admin,'workspaces/guest')));
  await deny(set(ref(admin,item),{...task,privateData:'test'}));
  await deny(set(ref(admin,item),{...task,projectId:null}));
  await allow(set(ref(admin,item),task));
  await allow(get(ref(admin,list)));
  await allow(get(ref(guest,list)));
  for (const other of [env.unauthenticatedContext().database(),db('foreign','foreign@example.test'),
                       db('unverified',member,false),db('unverifiedOwner',owner,false)]) {
    await deny(get(ref(other,list)));
    await deny(set(ref(other,item+'/done'),true));
    await deny(get(ref(other,privatePath)));
  }
  for (const path of ['/',privatePath,'workspaces/guest','assignedTasks','assignedTasks/other']) {
    await deny(get(ref(guest,path)));
  }
  for (const path of [privatePath,'workspaces/guest']) await deny(set(ref(guest,path),workspace));
  await deny(set(ref(guest,list+'/new'),task));
  await deny(set(ref(guest,list+'/new/done'),true));
  await deny(remove(ref(guest,item)));
  await deny(remove(ref(guest,item+'/done')));
  await deny(set(ref(guest,item+'/done'),'true'));
  for (const field of ['task','project','projectId']) await deny(set(ref(guest,item+'/'+field),'otro'));
  await deny(update(ref(guest,item),{task:'otro',done:true}));
  await allow(set(ref(guest,item+'/done'),true));
  await allow(set(ref(guest,item+'/done'),false));
  await allow(remove(ref(admin,item)));
  await deny(set(ref(guest,item+'/done'),true));
  console.log('Permisos verificados en el emulador local.');
} finally {
  await env.cleanup();
}
