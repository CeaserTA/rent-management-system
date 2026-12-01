/** Account entry points always use the dashboard application's canonical auth pages. */
export function workspaceLinks(){
  const base=process.env.NEXT_PUBLIC_WORKSPACE_URL?.trim()||'http://127.0.0.1:3000';
  const url=new URL(base);
  if(!['http:','https:'].includes(url.protocol))throw new Error('Workspace URL must use HTTP or HTTPS.');
  return {signin:new URL('/login',url).href,signup:new URL('/signup',url).href};
}
