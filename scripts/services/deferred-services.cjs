const actions=new Set(['prepare','doctor','lock','up','status','stop','test','api','worker']);
const action=process.argv[2]??'doctor';
if(!actions.has(action)){console.error('Unknown service action.');process.exitCode=2;}
else{
 console.log(JSON.stringify({action,status:'DEFERRED_BY_USER',localDockerAllowed:false,hostingPhase:10,servicesStarted:false,liveChecksPassed:false,reason:'The user requires software implementation first and hosting/server work last. No Docker or background service process is started.',reference:'docs/changes/CR-003-software-before-hosting.md'},null,2));
 if(!['doctor','status'].includes(action))process.exitCode=2;
}
