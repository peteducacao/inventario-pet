import { queueNewLoanReminder, triggerRecoveryEmail } from "./mail-bridge.js";
import {passwordSecurityMessage} from "./password-security.js";
// Identidades independentes de nomes: ID publico + credencial privada em cookie HttpOnly.
// O ID nao autentica. A tag PETiano so pode ser alterada pelo administrador.
const HEADERS = {"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const respond = (data,status=200,extra={}) => new Response(JSON.stringify(data),{status,headers:{...HEADERS,...extra}});
const error = (message,status=400) => respond({error:message},status);
const now = () => new Date().toISOString();
async function identityAudit(db,action,type,id,description,actor="Admin"){
 try{await db.prepare("INSERT INTO historico_admin(criado_em,responsavel,acao,tipo,registro_id,descricao) VALUES(?,?,?,?,?,?)")
   .bind(now(),clean(actor,100),clean(action,60),clean(type,50),Number.isInteger(Number(id))?Number(id):null,clean(description,1000)).run();}
 catch(e){console.error("Não foi possível gravar histórico",String(e).slice(0,160));}
}
const clean = (v,max=120)=>String(v??"").trim().slice(0,max);
const sha256 = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const randomHex = size => [...crypto.getRandomValues(new Uint8Array(size))].map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();
const publicUser = u => ({id:u.public_id,nome:u.nome,email:u.email||"",tag:u.papel,criado_em:u.criado_em,ativo:u.ativo===1,login:u.login||null,precisa_criar_login:!u.login,trocar_senha:!!u.must_change_password,notificar_email:Number(u.notificar_email)!==0});
const expiry = () => new Date(Date.now()+30*86400000).toISOString();
const authCookie = "__Host_pet_identity";
const cookieValue = req => (req.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(authCookie+"="))?.slice(authCookie.length+1)||"";
const setCookie = value => authCookie+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000";
const clearCookie = () => authCookie+"=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0";
const brazilDate = () => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const formatDateValid = x => {
  if(typeof x!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(x))return false;
  const d=new Date(x+"T12:00:00Z");
  return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===x;
};
async function bodyJson(req,max=6000){
  if(!req.headers.get("content-type")?.toLowerCase().includes("application/json"))throw Error("Use o formato JSON.");
  const raw=await req.text();if(raw.length>max)throw Error("Dados muito grandes.");
  let data;
  try{data=JSON.parse(raw);}catch{throw Error("Dados inválidos.");}
  if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Dados inválidos.");
  return data;
}
const rows = async(db,sql,args=[]) => (await db.prepare(sql).bind(...args).all()).results||[];
async function loggedIn(req,db){
  const token=cookieValue(req);
  if(!/^[0-9a-f-]{60,90}$/.test(token))return null;
  const user=await db.prepare("SELECT u.id,u.public_id,u.nome,u.papel,u.ativo,u.criado_em,u.ultimo_acesso,u.email,u.login,u.password_hash,u.password_salt,u.password_iterations,u.must_change_password,u.notificar_email FROM usuario_sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.hash=? AND s.expira_em>? AND u.ativo=1").bind(await sha256(token),now()).first();
  return user||null;
}
async function addSession(db,id){
  const token=crypto.randomUUID()+crypto.randomUUID();
  await db.prepare("INSERT INTO usuario_sessoes(hash,usuario_id,expira_em) VALUES(?,?,?)").bind(await sha256(token),id,expiry()).run();
  return setCookie(token);
}
async function rate(db,req,tag,max,windowH=24,globalScope=false) {
  const ip=clean(req.headers.get("CF-Connecting-IP")||"unknown",100);
  const marker=await sha256("identity:"+tag+":"+(globalScope?"geral":ip)+":"+new Date().toISOString().slice(0,10));
  const start=new Date(Date.now()-windowH*3600000).toISOString();
  const count=await db.prepare("SELECT COUNT(*) AS n FROM reserva_limites WHERE hash=? AND criado_em>=?").bind(marker,start).first();
  if((count?.n||0)>=max)return false;
  await db.prepare("INSERT INTO reserva_limites(hash,criado_em) VALUES(?,?)").bind(marker,now()).run();
  return true;
}
// PBKDF2 com sal unico. Nunca guardar senha ou credencial temporaria em texto puro.
const ITERATIONS=100000;
const username = value => clean(value,30).toLowerCase();
const validUsername = value => /^[a-z0-9][a-z0-9._-]{3,23}$/.test(value);
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length<=180;
// Sem exigência de número mínimo de dígitos. Limite técnico amplo para prevenir abuso de memória.
const MAX_PASSWORD_LENGTH=2048;
const validPassword = value => typeof value==="string" && value.length>=1 && value.length<=MAX_PASSWORD_LENGTH;
const secureEquals = (a,b) => {
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
};
async function hashPassword(password,salt,iterations=ITERATIONS) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const saltBytes=new Uint8Array((salt.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:saltBytes,iterations},key,256);
  return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function verifyPassword(value,user) {
  if(!user.password_salt||!user.password_hash||!user.password_iterations||typeof value!=="string")return false;
  const digest=await hashPassword(value,user.password_salt,user.password_iterations);
  return secureEquals(digest,user.password_hash);
}
const securityFields=async secret => {
  const salt=randomHex(16),hash=await hashPassword(secret,salt);
  return {salt,hash};
};
const maybeDuplicate=e=>String(e?.message||e).includes("UNIQUE")||String(e?.message||e).includes("constraint failed");
const duplicateEmailError=e=>String(e?.message||e).includes("EMAIL_JA_CADASTRADO");
const emailInUse=(db,email,except=null)=>db.prepare("SELECT 1 AS n FROM usuarios WHERE lower(trim(email))=? AND id!=COALESCE(?,-1) LIMIT 1").bind(email,except).first();
const RECOVERY_REPLY={ok:true,mensagem:"Se existir uma conta ativa com esse e-mail, você receberá instruções de recuperação."};
async function enqueueIdentityNotice(db,id,email,subject,message,type="aviso",recoveryHash=null){
  await db.prepare("INSERT INTO identity_mail_queue(usuario_id,tipo,recovery_hash,destinatario,assunto,mensagem,criado_em) VALUES(?,?,?,?,?,?,?)")
    .bind(id,type,recoveryHash,email,subject,message,now()).run();
}
function revokeRecovery(db,id){
  return [
    db.prepare("UPDATE identity_recovery_tokens SET usado_em=COALESCE(usado_em,?) WHERE usuario_id=? AND usado_em IS NULL").bind(now(),id),
    db.prepare("UPDATE identity_mail_queue SET situacao='cancelado',mensagem='' WHERE usuario_id=? AND tipo='recuperacao' AND situacao IN ('pendente','processando','erro')").bind(id)
  ];
}
async function passwordNotice(req,env,ctx,id,email,subject,action){
  if(!validEmail(email))return;
  try{
    await enqueueIdentityNotice(env.DB,id,email,subject,passwordSecurityMessage(req,"Inventário PET",action,"https://inventario-pet.pet-educacao.workers.dev/"));
    if(ctx?.waitUntil)ctx.waitUntil(triggerRecoveryEmail(env));
  }catch(error){console.error("Falha ao enfileirar alerta de segurança.");}
}
async function requestPasswordRecovery(req,env,ctx){
  const payload=await bodyJson(req,3000),email=clean(payload.email,180).toLowerCase();
  // Não revelar se este endereço pertence a uma conta.
  if(!validEmail(email))return respond(RECOVERY_REPLY);
  if(!await rate(env.DB,req,"recuperar",12,24))return respond(RECOVERY_REPLY);
  const found=await rows(env.DB,"SELECT id,email FROM usuarios WHERE lower(trim(email))=? AND ativo=1 AND login IS NOT NULL LIMIT 2",[email]);
  if(found.length!==1)return respond(RECOVERY_REPLY);
  const u=found[0],start=new Date(Date.now()-15*60000).toISOString();
  const recent=await env.DB.prepare("SELECT 1 AS n FROM identity_recovery_tokens WHERE usuario_id=? AND criado_em>? LIMIT 1").bind(u.id,start).first();
  if(recent)return respond(RECOVERY_REPLY);
  const secret=randomHex(32),hash=await sha256(secret),expires=new Date(Date.now()+30*60000).toISOString();
  const link="https://inventario-pet.pet-educacao.workers.dev/#redefinir="+secret;
  const mail="Uma recuperação de senha foi solicitada para sua conta do Inventário PET Educação.\n\nAbra este link para definir outra senha (válido por 30 minutos e apenas uma vez):\n"+link+"\n\nSe não solicitou, ignore a mensagem. Sua senha atual continua válida.";
  await env.DB.batch([
    env.DB.prepare("UPDATE identity_recovery_tokens SET usado_em=? WHERE usuario_id=? AND usado_em IS NULL").bind(now(),u.id),
    env.DB.prepare("UPDATE identity_mail_queue SET situacao='cancelado',mensagem='' WHERE usuario_id=? AND tipo='recuperacao' AND situacao IN ('pendente','processando')").bind(u.id),
    env.DB.prepare("INSERT INTO identity_recovery_tokens(hash,usuario_id,criado_em,expira_em) VALUES(?,?,?,?)").bind(hash,u.id,now(),expires),
    env.DB.prepare("INSERT INTO identity_mail_queue(usuario_id,tipo,recovery_hash,destinatario,assunto,mensagem,criado_em) VALUES(?,'recuperacao',?,?,?,?,?)").bind(u.id,hash,email,"Recuperar senha - Inventário PET",mail,now())
  ]);
  // O envio rápido é opcional; falhas não invalidam o link nem expõem a conta.
  // O gatilho periódico continua processando a mesma fila com trava contra duplicação.
  if(ctx?.waitUntil)ctx.waitUntil(triggerRecoveryEmail(env));
  return respond(RECOVERY_REPLY);
}

async function completePasswordRecovery(req,env,ctx){
  const payload=await bodyJson(req,12000),secret=String(payload.token||""),password=payload.nova_senha;
  if(!/^[A-F0-9]{64}$/.test(secret)||!validPassword(password))return error("Link inválido ou expirado.",400);
  if(!await rate(env.DB,req,"redefinir-senha",35,1))return error("Muitas tentativas. Tente mais tarde.",429);
  const hash=await sha256(secret);
  const token=await env.DB.prepare("SELECT r.usuario_id,u.email FROM identity_recovery_tokens r JOIN usuarios u ON u.id=r.usuario_id WHERE r.hash=? AND r.usado_em IS NULL AND r.expira_em>? AND u.ativo=1 AND u.login IS NOT NULL").bind(hash,now()).first();
  if(!token)return error("Link inválido, expirado ou já utilizado.",400);
  const {salt,hash:passHash}=await securityFields(password);
  // Um único pedido pode consumir o token, mesmo se houver acessos simultâneos.
  const marked=await env.DB.prepare("UPDATE identity_recovery_tokens SET usado_em=? WHERE hash=? AND usado_em IS NULL AND expira_em>?").bind(now(),hash,now()).run();
  if(marked.meta?.changes!==1)return error("Link inválido, expirado ou já utilizado.",400);
  await env.DB.batch([
    env.DB.prepare("UPDATE usuarios SET password_hash=?,password_salt=?,password_iterations=?,must_change_password=0,atualizado_em=? WHERE id=?").bind(passHash,salt,ITERATIONS,now(),token.usuario_id),
    env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(token.usuario_id),
    env.DB.prepare("UPDATE identity_recovery_tokens SET usado_em=COALESCE(usado_em,?) WHERE usuario_id=?").bind(now(),token.usuario_id),
    env.DB.prepare("UPDATE identity_mail_queue SET situacao='cancelado',mensagem='' WHERE usuario_id=? AND tipo='recuperacao' AND situacao IN ('pendente','processando')").bind(token.usuario_id)
  ]);
  await passwordNotice(req,env,ctx,token.usuario_id,token.email,"Senha redefinida - Inventário PET","A senha da sua conta foi redefinida por meio de um link de recuperação.");
  return respond({ok:true,mensagem:"Senha redefinida. Entre com seu login e a nova senha."});
}

async function register(req,env){
  const db=env.DB,existing=await loggedIn(req,db);
  if(existing)return respond({ok:true,usuario:publicUser(existing),ja_cadastrado:true});
  const b=await bodyJson(req,12000),nome=clean(b.nome,80),login=username(b.login),email=clean(b.email,180).toLowerCase(),password=b.senha;
  if(nome.length<2)return error("Informe seu nome.");
  if(!validEmail(email))return error("Informe um e-mail válido para criar sua conta.");
  if(!validUsername(login))return error("O login deve ter de 4 a 24 caracteres: letras sem acentos, números, ponto, traço ou _.");
  if(!validPassword(password))return error("Informe uma senha com até 2.048 caracteres.");
  if(!await rate(db,req,"cadastro",20))return error("Limite de cadastros atingido. Tente mais tarde.",429);
  const taken=await db.prepare("SELECT 1 AS n FROM usuarios WHERE login=?").bind(login).first();
  if(taken)return error("Este nome de usuário já está em uso.",409);
   if(await emailInUse(db,email))return error("Este e-mail já está cadastrado.",409);
  const {hash,salt}=await securityFields(password),time=now(),recoveryHash=await sha256(crypto.randomUUID());
  let user;
  for(let attempt=0;attempt<4;attempt++){
    const publicId="PET-"+randomHex(6);
    try{
      const result=await db.prepare("INSERT INTO usuarios(public_id,nome,email,papel,ativo,recovery_hash,criado_em,atualizado_em,login,password_hash,password_salt,password_iterations,must_change_password) VALUES (?,?,?,'visitante',1,?,?,?,?,?,?,?,0)").bind(publicId,nome,email,recoveryHash,time,time,login,hash,salt,ITERATIONS).run();
      user=await db.prepare("SELECT * FROM usuarios WHERE id=?").bind(result.meta.last_row_id).first();
      break;
    }catch(e){
      if(duplicateEmailError(e))return error("Este e-mail já está cadastrado.",409);
       if(!maybeDuplicate(e))throw e;
      const clash=await db.prepare("SELECT 1 AS n FROM usuarios WHERE login=?").bind(login).first();
      if(clash)return error("Este nome de usuário já está em uso.",409);
    }
  }
  if(!user)return error("Não foi possível criar a conta.",503);
  const session=await addSession(db,user.id);
  return respond({ok:true,usuario:publicUser(user)},201,{"set-cookie":session});
}
async function loginUser(req,env){
  const db=env.DB,b=await bodyJson(req,12000),login=username(b.login);
  if(!validUsername(login)||!validPassword(b.senha))return error("Login ou senha incorretos.",401);
  if(!await rate(db,req,"login:"+login,12,1)||!await rate(db,req,"login:"+login,80,1,true))return error("Muitas tentativas de login. Tente mais tarde.",429);
  const u=await db.prepare("SELECT * FROM usuarios WHERE login=? AND ativo=1").bind(login).first();
  if(!u||!await verifyPassword(b.senha,u))return error("Login ou senha incorretos.",401);
  const session=await addSession(db,u.id);
  await db.prepare("UPDATE usuarios SET ultimo_acesso=? WHERE id=?").bind(now(),u.id).run();
  return respond({ok:true,usuario:publicUser(u)},200,{"set-cookie":session});
}
// Conversao de perfis antigos: requer a sessao privada ja existente, nunca apenas o ID.
async function upgradeLegacy(req,env){
  const user=await loggedIn(req,env.DB);
  if(!user)return error("Entre no perfil antigo neste aparelho ou peça redefinição ao administrador.",401);
  if(user.login)return error("Esta conta já usa login e senha.",409);
  const b=await bodyJson(req,12000),login=username(b.login),email=clean(b.email,180).toLowerCase(),password=b.senha;
  if(!validEmail(email))return error("Informe um e-mail válido para atualizar seu cadastro.");
  if(!validUsername(login))return error("Escolha um login de 4 a 24 caracteres (letras, números, ponto, _ ou traço).");
  if(!validPassword(password))return error("Informe uma senha com até 2.048 caracteres.");
  if(await env.DB.prepare("SELECT 1 AS n FROM usuarios WHERE login=?").bind(login).first())return error("Este login já está em uso.",409);
   if(await emailInUse(env.DB,email,user.id))return error("Este e-mail já está cadastrado.",409);
  const {hash,salt}=await securityFields(password);
  try {
    const applied=await env.DB.batch([
      env.DB.prepare("UPDATE usuarios SET login=?,email=?,password_hash=?,password_salt=?,password_iterations=?,must_change_password=0,atualizado_em=? WHERE id=? AND login IS NULL").bind(login,email,hash,salt,ITERATIONS,now(),user.id),
      env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(user.id)
    ]);
    if(applied[0].meta?.changes!==1)return error("Conta já atualizada. Entre com login e senha.",409);
  }catch(e){if(duplicateEmailError(e))return error("Este e-mail já está cadastrado.",409);if(maybeDuplicate(e))return error("Este login já está em uso.",409);throw e;}
  const session=await addSession(env.DB,user.id);
  const updated=await env.DB.prepare("SELECT * FROM usuarios WHERE id=?").bind(user.id).first();
  return respond({ok:true,usuario:publicUser(updated)},200,{"set-cookie":session});
}
async function changePassword(req,env,ctx){
  const u=await loggedIn(req,env.DB);
  if(!u)return error("Entre no seu perfil antes de alterar a senha.",401);
  if(!u.login)return error("Primeiro configure login e senha para o perfil antigo.",409);
  const b=await bodyJson(req,12000),newPassword=b.nova_senha;
  if(!validPassword(newPassword))return error("Informe uma nova senha com até 2.048 caracteres.");
  if(!u.must_change_password&&!await verifyPassword(b.senha_atual,u))return error("Senha atual incorreta.",401);
  if(await verifyPassword(newPassword,u))return error("Escolha uma senha diferente da anterior.");
  const {hash,salt}=await securityFields(newPassword);
  await env.DB.batch([
    env.DB.prepare("UPDATE usuarios SET password_hash=?,password_salt=?,password_iterations=?,must_change_password=0,atualizado_em=? WHERE id=?").bind(hash,salt,ITERATIONS,now(),u.id),
    env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(u.id),
    ...revokeRecovery(env.DB,u.id)
  ]);
  const session=await addSession(env.DB,u.id);
  await passwordNotice(req,env,ctx,u.id,u.email,"Senha alterada - Inventário PET","A senha da sua conta foi alterada no perfil.");
  return respond({ok:true,usuario:{...publicUser(u),trocar_senha:false}},200,{"set-cookie":session});
}
async function updateEmail(req,env,user){
  if(!user)return error("Entre na sua conta para cadastrar o e-mail.",401);
  if(!user.login||user.must_change_password)return error("Finalize o acesso à sua conta antes de cadastrar o e-mail.",403);
  const b=await bodyJson(req,3000),email=clean(b.email,180).toLowerCase();
  if(!validEmail(email))return error("Informe um e-mail válido.");
  if(!await verifyPassword(b.senha_atual,user))return error("Senha atual incorreta.",401);
  if(await emailInUse(env.DB,email,user.id))return error("Este e-mail já está cadastrado.",409);
  const previous=clean(user.email,180).toLowerCase();
  try{
    await env.DB.batch([
      env.DB.prepare("UPDATE usuarios SET email=?,atualizado_em=? WHERE id=?").bind(email,now(),user.id),
      env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(user.id),
      env.DB.prepare("UPDATE identity_recovery_tokens SET usado_em=? WHERE usuario_id=? AND usado_em IS NULL").bind(now(),user.id),
      env.DB.prepare("UPDATE identity_mail_queue SET situacao='cancelado',mensagem='' WHERE usuario_id=? AND tipo='recuperacao' AND situacao IN ('pendente','processando')").bind(user.id)
    ]);
  }catch(e){if(duplicateEmailError(e)||maybeDuplicate(e))return error("Este e-mail já está cadastrado.",409);throw e;}
  const session=await addSession(env.DB,user.id);
  if(previous&&previous!==email)await enqueueIdentityNotice(env.DB,user.id,previous,"E-mail alterado - Inventário PET","O e-mail associado à sua conta do Inventário PET Educação foi alterado. Se não reconhece esta ação, procure imediatamente a equipe do PET.");
  return respond({ok:true,usuario:{...publicUser(user),email}},200,{"set-cookie":session});
}
async function rename(req,env,user){
  if(!user)return error("Cadastre seu perfil antes de editar o nome.",401);
  const b=await bodyJson(req,3000),name=clean(b.nome,80);
  if(name.length<2)return error("Informe seu nome.");
  await env.DB.prepare("UPDATE usuarios SET nome=?,atualizado_em=? WHERE id=?").bind(name,now(),user.id).run();
  return respond({ok:true,usuario:{...publicUser(user),nome:name}});
}
async function listMine(db,user){
  const list=await rows(db,"SELECT r.id,r.componente_id,r.quantidade,r.data_inicio,r.data_devolucao,r.sem_prazo,r.status,r.observacao,r.solicitado_em,r.retirado_em,r.devolvido_em,r.devolucao_solicitada_em,r.devolucao_solicitada_observacao,r.tipo,c.nome AS componente_nome FROM reservas r JOIN componentes c ON c.id=r.componente_id WHERE r.usuario_id=? AND (r.status NOT IN ('devolvida','recusada','cancelada') OR r.id IN (SELECT id FROM reservas WHERE usuario_id=? AND status IN ('devolvida','recusada','cancelada') ORDER BY solicitado_em DESC, id DESC LIMIT 300)) ORDER BY r.solicitado_em DESC, r.id DESC",[user.id,user.id]);
  return respond({ok:true,retiradas:list});
}
async function withdraw(req,env,user){
  if(!user)return error("Entre na sua conta pessoal antes de retirar materiais.",401);
  if(user.papel!=="petiano")return error("Somente PETianos autorizados podem retirar materiais diretamente.",403);
  const b=await bodyJson(req,5000),id=Number(b.componente_id),quantity=Number(b.quantidade),due=clean(b.data_devolucao,10),email=clean(user.email,180).toLowerCase(),note=clean(b.observacao,500);
  if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(quantity)||quantity<1||quantity>1000)return error("Material ou quantidade inválidos.");
  if(due&&(!formatDateValid(due)||due<brazilDate()))return error("Informe uma data de devolução válida.");
  if(!validEmail(email))return error("Cadastre seu e-mail em Minha conta antes de retirar materiais.");
  const item=await env.DB.prepare("SELECT id,nome,quantidade,em_uso,com_defeito,mostrar_quantidade,arquivado,categoria_id,permitir_emprestimos,permitir_petianos FROM componentes WHERE id=?").bind(id).first();
  if(!item)return error("Material não encontrado.",404);
  const cat=await env.DB.prepare("SELECT arquivada,permitir_emprestimos,permitir_petianos FROM categorias WHERE id=?").bind(item.categoria_id).first();
  if(item.arquivado===1||cat?.arquivada===1)return error("Material arquivado. Procure o administrador.",409);
  if(!cat||Number(cat.permitir_petianos)===0||Number(item.permitir_petianos)===0)return error("Retirada para PETianes desativada nesta categoria ou material.",409);
  if(item.quantidade-item.em_uso<quantity)return error("Estoque insuficiente para retirada.",409);
  const stamp=now(),actor=user.nome+" ("+user.public_id+")",today=brazilDate();
  const fields=["componente_id","nome_solicitante","contato","email","quantidade","data_inicio","data_devolucao","status","observacao","solicitado_em","retirado_em","responsavel_admin","usuario_id","tipo","sem_prazo"];
  const values=[id,user.nome,"",email,quantity,today,due||today,"retirada",note,stamp,stamp,actor,user.id,"retirada_direta",due?0:1];
  const batch=await env.DB.batch([
    env.DB.prepare("INSERT INTO reservas ("+fields.join(",")+") VALUES ("+fields.map(()=>"?").join(",")+")").bind(...values),
    env.DB.prepare("UPDATE componentes SET em_uso=em_uso+?,ultima_alteracao=?,ultimo_responsavel=?,detalhes_alteracao=? WHERE id=? AND quantidade-em_uso>=?").bind(quantity,stamp,actor,"Retirada direta: "+quantity+" unidade(s)",id,quantity)
  ]);
  if(batch[0].meta?.changes!==1||batch[1].meta?.changes!==1)return error("Não foi possível registrar a retirada.",409);
  await identityAudit(env.DB,"Retirada direta","material",id,item.nome+" · "+quantity+" unidade(s)",actor);
  await queueNewLoanReminder(env,batch[0].meta.last_row_id);
  return respond({ok:true,retirada_id:batch[0].meta.last_row_id},201);
}
async function memberReturn(req,env,user){
  if(!user)return error("Entre em sua conta para registrar a devolução.",401);
  if(!user.login||user.must_change_password)return error("Finalize o cadastro da conta para devolver materiais.",403);
  const b=await bodyJson(req,3000),id=Number(b.id),discarded=Number(b.descartados ?? b.defeituosos ?? 0),note=clean(b.observacao,500);
  if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(discarded)||discarded<0)return error("Identificação ou quantidade inválida.");
  const r=await env.DB.prepare("SELECT * FROM reservas WHERE id=? AND usuario_id=? AND status='retirada'").bind(id,user.id).first();
  if(!r)return error("Retirada não encontrada ou já devolvida.",404);
  if(user.papel!=="petiano"){
    // Visitantes informam que entregaram o material; o estoque e a retirada só são liberados após conferência do Admin.
    if(discarded!==0)return error("Somente o Admin pode informar descartes na devolução de visitantes.",403);
    if(r.devolucao_solicitada_em)return error("A entrega já foi informada e aguarda a confirmação do Admin.",409);
    const stamp=now(),actor=user.nome+" ("+user.public_id+")";
    const pending=await env.DB.prepare("UPDATE reservas SET devolucao_solicitada_em=?,devolucao_solicitada_observacao=? WHERE id=? AND usuario_id=? AND status='retirada' AND devolucao_solicitada_em IS NULL")
      .bind(stamp,note,id,user.id).run();
    if(pending.meta?.changes!==1)return error("Não foi possível informar a devolução. Atualize a página.",409);
    await identityAudit(env.DB,"Informou devolução","reserva",id,"Aguardando confirmação do Admin · "+r.quantidade+" unidade(s)",actor);
    return respond({ok:true,aguardando_confirmacao:true,mensagem:"Entrega informada. O Admin confirmará o recebimento antes de liberar o estoque."});
  }
  if(discarded>r.quantidade)return error("O descarte não pode ultrapassar a quantidade retirada.");
  const component=await env.DB.prepare("SELECT quantidade,em_uso FROM componentes WHERE id=?").bind(r.componente_id).first();
  if(!component||component.em_uso<r.quantidade||component.quantidade<discarded)return error("Estoque em uso inconsistente. Procure o administrador.",409);
  const stamp=now(),actor=user.nome+" ("+user.public_id+")";
  // Em uma mesma transacao, atualizar o estoque apenas se a retirada ainda estiver ativa.
  const done=await env.DB.batch([
    // O saldo só é reduzido quando esta retirada ainda pertence ao titular e está ativa.
    // changes() evita concluir a reserva ou descartar filamento se a baixa falhar.
    env.DB.prepare("UPDATE componentes SET em_uso=em_uso-?,quantidade=quantidade-?,com_defeito=0,ultima_alteracao=?,ultimo_responsavel=?,detalhes_alteracao=? WHERE id=? AND em_uso>=? AND quantidade>=? AND EXISTS(SELECT 1 FROM reservas WHERE id=? AND usuario_id=? AND status='retirada') AND (?=0 OR NOT EXISTS(SELECT 1 FROM filamentos WHERE componente_id=?) OR EXISTS(SELECT 1 FROM filamentos WHERE componente_id=? AND quantidade>=?))")
      .bind(r.quantidade,discarded,stamp,actor,"Devolução de "+r.quantidade+" unidade(s)"+(discarded?" • "+discarded+" descartada(s)":""),r.componente_id,r.quantidade,discarded,id,user.id,discarded,r.componente_id,r.componente_id,discarded),
    env.DB.prepare("UPDATE reservas SET status='devolvida',devolvido_em=?,responsavel_admin=?,observacao=? WHERE id=? AND usuario_id=? AND status='retirada' AND changes()=1").bind(stamp,actor,note||r.observacao,id,user.id),
    env.DB.prepare("UPDATE filamentos SET quantidade=quantidade-? WHERE componente_id=? AND quantidade>=? AND changes()=1").bind(discarded,r.componente_id,discarded)
  ]);
  if(done[0].meta?.changes!==1||done[1].meta?.changes!==1)return error("Não foi possível registrar a devolução.",409);
  // PETiane confirmou a devolução: não criar notificação redundante no próprio sino.
  await identityAudit(env.DB,"Devolução pelo titular","material",r.componente_id,"Reserva #"+id+" · "+r.quantidade+" unidade(s)"+(discarded?" · "+discarded+" descartada(s)":""),actor);
  return respond({ok:true});
}
async function updateNotificationPreferences(req,env,user){
  if(!user)return error("Entre na sua conta para configurar notificações.",401);
  if(!user.login||user.must_change_password)return error("Finalize o acesso à sua conta.",403);
  const b=await bodyJson(req,1000);
  if(typeof b.notificar_email!=="boolean"||Object.keys(b).some(k=>k!=="notificar_email"))return error("Informe somente a preferência de notificações.");
  await env.DB.prepare("UPDATE usuarios SET notificar_email=?,atualizado_em=? WHERE id=?").bind(b.notificar_email?1:0,now(),user.id).run();
  return respond({ok:true,notificar_email:b.notificar_email});
}
async function adminUpdate(req,env){
  const b=await bodyJson(req,3000);
  const id=clean(b.id,30).toUpperCase(),tag=clean(b.tag,20).toLowerCase();
  if(!/^PET-[0-9A-F]{12}$/.test(id))return error("ID inválido.");
  if(!["visitante","petiano"].includes(tag))return error("Cargo inválido.");
  const active=b.ativo===false?0:1;
  const user=await env.DB.prepare("SELECT id FROM usuarios WHERE public_id=?").bind(id).first();
  if(!user)return error("Usuário não encontrado.",404);
  if(Object.hasOwn(b,"notificar_email"))return error("A preferência de notificações pertence ao titular da conta.",403);
  await env.DB.prepare("UPDATE usuarios SET papel=?,ativo=?,atualizado_em=? WHERE id=?").bind(tag,active,now(),user.id).run();
  if(!active)await env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(user.id).run();
  await identityAudit(env.DB,"Alterou acesso","usuario",user.id,id+" · "+tag+" · "+(active?"Ativo":"Bloqueado"));
  return respond({ok:true});
}
// A senha temporaria so aparece na resposta do reset; os valores armazenados sao hash+sal.
async function adminResetPassword(req,env,ctx){
  const b=await bodyJson(req,3000),id=clean(b.id,30).toUpperCase(),login=username(b.login);
  if(!/^PET-[0-9A-F]{12}$/.test(id))return error("ID inválido.");
  if(!validUsername(login))return error("Informe um login válido, de 4 a 24 caracteres.");
  const user=await env.DB.prepare("SELECT id,public_id,nome,ativo,login,email FROM usuarios WHERE public_id=?").bind(id).first();
  if(!user)return error("Usuário não encontrado.",404);
  if(user.ativo!==1)return error("Usuário bloqueado.",409);
  const owner=await env.DB.prepare("SELECT id FROM usuarios WHERE login=? AND id!=?").bind(login,user.id).first();
  if(owner)return error("Esse login já está em uso.",409);
  const temporary="PET-"+randomHex(12);
  const {hash,salt}=await securityFields(temporary);
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE usuarios SET login=?,password_hash=?,password_salt=?,password_iterations=?,must_change_password=1,atualizado_em=? WHERE id=?").bind(login,hash,salt,ITERATIONS,now(),user.id),
      env.DB.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(user.id),
      ...revokeRecovery(env.DB,user.id)
    ]);
  }catch(e){if(maybeDuplicate(e))return error("Esse login já está em uso.",409);throw e;}
  await identityAudit(env.DB,"Redefiniu senha","usuario",user.id,user.nome+" · login "+login);
  await passwordNotice(req,env,ctx,user.id,user.email,"Senha redefinida pela administração - Inventário PET","A administração redefiniu a senha da sua conta. A localização e o dispositivo abaixo correspondem à ação administrativa.");
  return respond({ok:true,id:user.public_id,nome:user.nome,login,senha_temporaria:temporary});
}
// Exclusão de conta: sem apagar o histórico de movimentações e sem afetar empréstimos ativos.
// O mesmo fluxo transacional protege a exclusão pelo Admin e pelo próprio titular.
async function deleteAccount(db,user,actor="Admin",selfService=false){
  const pending=await db.prepare("SELECT COUNT(*) AS n FROM reservas WHERE usuario_id=? AND status IN ('pendente','aprovada','retirada')").bind(user.id).first();
  if(Number(pending?.n||0)>0)return error("Há reservas ou retiradas em andamento nesta conta. Conclua-as antes de excluir.",409);
  await db.batch([
    // Não enviar e-mails após o titular encerrar a conta. Preservar apenas registros já enviados.
    db.prepare("UPDATE mail_queue SET situacao='cancelado',token_reserva=NULL,ultimo_erro='Conta excluída' WHERE reserva_id IN (SELECT id FROM reservas WHERE usuario_id=?) AND situacao IN ('pendente','processando','erro')").bind(user.id),
    db.prepare("UPDATE identity_mail_queue SET situacao='cancelado',mensagem='',token_reserva=NULL WHERE usuario_id=? AND situacao IN ('pendente','processando','erro')").bind(user.id),
    db.prepare("UPDATE reservas SET usuario_id=NULL WHERE usuario_id=? AND status NOT IN ('pendente','aprovada','retirada')").bind(user.id),
    db.prepare("DELETE FROM usuario_sessoes WHERE usuario_id=?").bind(user.id),
    db.prepare("DELETE FROM usuarios WHERE id=? AND NOT EXISTS (SELECT 1 FROM reservas WHERE usuario_id=? AND status IN ('pendente','aprovada','retirada'))").bind(user.id,user.id)
  ]);
  // A exclusão condicional também impede operações concorrentes de retirar materiais.
  const remains=await db.prepare("SELECT id FROM usuarios WHERE id=?").bind(user.id).first();
  if(remains)return error("A conta não pôde ser excluída. Confira se há movimentações em aberto.",409);
  await identityAudit(db,selfService?"Excluiu a própria conta":"Excluiu usuário","usuario",user.id,user.nome+" · "+user.public_id,actor);
  return null;
}
async function adminDeleteUser(req,env){
  const b=await bodyJson(req,3000),id=clean(b.id,30).toUpperCase();
  if(!/^PET-[0-9A-F]{12}$/.test(id))return error("ID inválido.");
  const user=await env.DB.prepare("SELECT id,public_id,nome FROM usuarios WHERE public_id=?").bind(id).first();
  if(!user)return error("Usuário não encontrado.",404);
  const failed=await deleteAccount(env.DB,user);
  if(failed)return failed;
  return respond({ok:true,excluido:id});
}
async function selfDeleteAccount(req,env,user){
  if(!user)return error("Entre na sua conta pessoal para excluí-la.",401);
  if(!user.login||!user.password_hash)return error("Finalize o cadastro da conta antes de excluí-la.",403);
  const b=await bodyJson(req,3500);
  if(b.confirmar!==true)return error("Confirme a exclusão da sua conta.",400);
  if(!await verifyPassword(b.senha_atual,user))return error("Senha atual incorreta.",401);
  const failed=await deleteAccount(env.DB,user,user.nome,true);
  if(failed)return failed;
  return respond({ok:true},200,{"set-cookie":clearCookie()});
}
async function adminList(env){
  // Contar no D1, e não apenas na página carregada, para manter totais corretos.
  const summary=await env.DB.prepare("SELECT COUNT(*) AS todos,COALESCE(SUM(CASE WHEN papel='petiano' THEN 1 ELSE 0 END),0) AS petiano,COALESCE(SUM(CASE WHEN papel='visitante' THEN 1 ELSE 0 END),0) AS visitante FROM usuarios").first();
  const list=await rows(env.DB,"SELECT public_id AS id,nome,email,login,must_change_password,papel AS tag,ativo,notificar_email,criado_em,ultimo_acesso FROM usuarios ORDER BY criado_em DESC LIMIT 1500");
  // Contar TODAS as retiradas em uso: PETianes diretos e reservas de visitantes aprovadas.
  const loans=await rows(env.DB,"SELECT usuario_id,COUNT(*) AS n FROM reservas WHERE status='retirada' AND usuario_id IS NOT NULL GROUP BY usuario_id");
  const usersIds=await rows(env.DB,"SELECT id,public_id FROM usuarios WHERE id IN (SELECT DISTINCT usuario_id FROM reservas WHERE status='retirada' AND usuario_id IS NOT NULL)");
  const map=new Map(usersIds.map(x=>[x.id,x.public_id])),counts=new Map(loans.map(x=>[map.get(x.usuario_id),x.n]));
  return respond({ok:true,usuarios:list.map(x=>({...x,retiradas_ativas:counts.get(x.id)||0})),
    totais:{todos:Number(summary?.todos)||0,petiano:Number(summary?.petiano)||0,visitante:Number(summary?.visitante)||0}});
}
export async function identityAPI(req,env,adminAuth,ctx){
  const url=new URL(req.url),path=url.pathname,method=req.method,db=env.DB;
  if(!path.startsWith("/api/identity/")&&!path.startsWith("/api/member/")&&!path.startsWith("/api/admin/users")&&!path.startsWith("/api/my/")&&!path.startsWith("/api/notifications"))return null;
  if(path==="/api/identity/register"&&method==="POST")return register(req,env);
  if(path==="/api/identity/login"&&method==="POST")return loginUser(req,env);
  if(path==="/api/identity/upgrade"&&method==="POST")return upgradeLegacy(req,env);
  if(path==="/api/identity/password"&&method==="POST")return changePassword(req,env,ctx);
  if(path==="/api/identity/recover"&&method==="POST")return requestPasswordRecovery(req,env,ctx);
  if(path==="/api/identity/reset-by-email"&&method==="POST")return completePasswordRecovery(req,env,ctx);
  if(path==="/api/identity/notifications"){
    if(method!=="POST")return error("Método não permitido.",405);
    return updateNotificationPreferences(req,env,await loggedIn(req,db));
  }
  if(path==="/api/identity/email"&&method==="POST")return updateEmail(req,env,await loggedIn(req,db));
  if(path==="/api/identity/recovery-code")return error("Código antigo desativado. Utilize recuperação por e-mail.",410);
  if(path==="/api/identity/me"&&method==="GET"){
    const u=await loggedIn(req,db);
    return respond({ok:true,usuario:u?publicUser(u):null});
  }
  if(path==="/api/identity/delete"&&method==="POST")return selfDeleteAccount(req,env,await loggedIn(req,db));
  if(path==="/api/identity/delete")return error("Método não permitido.",405);
  if(path==="/api/identity/logout"&&method==="POST"){
    const token=cookieValue(req);
    if(token)await db.prepare("DELETE FROM usuario_sessoes WHERE hash=?").bind(await sha256(token)).run();
    return respond({ok:true},200,{"set-cookie":clearCookie()});
  }
  if(path==="/api/admin/users/password" || path==="/api/admin/users/delete"){
    if(!await adminAuth())return error("Acesso administrativo necessário.",401);
    if(method!=="POST")return error("Método não permitido.",405);
    return path.endsWith("/password")?adminResetPassword(req,env,ctx):adminDeleteUser(req,env);
  }
  if(path==="/api/admin/users"){
    if(!await adminAuth())return error("Acesso administrativo necessário.",401);
    if(method==="GET")return adminList(env);
    if(method==="POST")return adminUpdate(req,env);
    return error("Método inválido.",405);
  }
  const u=await loggedIn(req,db);
  if(path==="/api/my/loans"&&method==="GET"){
    if(!u)return error("Entre em sua conta para consultar os empréstimos.",401);
    // Manter todas as reservas abertas/retiradas visíveis, mesmo depois de 250 conclusões.
    const loanRows=await rows(db,"SELECT r.id,r.componente_id,r.quantidade,r.data_inicio,r.data_devolucao,r.status,r.solicitado_em,r.retirado_em,r.devolvido_em,r.devolucao_solicitada_em,r.devolucao_solicitada_observacao,r.responsavel_admin,r.tipo,c.nome AS componente_nome,c.imagem AS componente_imagem FROM reservas r LEFT JOIN componentes c ON c.id=r.componente_id WHERE r.usuario_id=? AND (r.status NOT IN ('devolvida','recusada','cancelada') OR r.id IN (SELECT id FROM reservas WHERE usuario_id=? AND status IN ('devolvida','recusada','cancelada') ORDER BY solicitado_em DESC, id DESC LIMIT 250)) ORDER BY r.solicitado_em DESC, r.id DESC",[u.id,u.id]);
    return respond({ok:true,emprestimos:loanRows});
  }
  if(path==="/api/notifications"&&method==="GET"){
    if(!u)return respond({ok:true,notificacoes:[],nao_lidas:0});
    // Ocultar também os avisos antigos de auto-devolução que já lotaram o sino
    // dos PETianes, sem apagar notificações de decisões do administrador.
    const isPetiane=u.papel==="petiano";
    const sql="SELECT id,reserva_id,titulo,mensagem,tipo,criada_em,lida_em FROM notificacoes WHERE usuario_id=?"+
      (isPetiane?" AND NOT (tipo='devolucao' AND titulo='Devolução registrada' AND mensagem='A devolução de seu material foi registrada.')":"")+
      " ORDER BY criada_em DESC LIMIT 50";
    const notices=await rows(db,sql,[u.id]);
    return respond({ok:true,notificacoes:notices,nao_lidas:notices.filter(n=>!n.lida_em).length});
  }
  if(path==="/api/notifications/read"&&method==="POST"){
    if(!u)return error("Entre em sua conta.",401);
    const payload=await bodyJson(req,1000);
    if(payload.todos===true)await db.prepare("UPDATE notificacoes SET lida_em=? WHERE usuario_id=? AND lida_em IS NULL").bind(now(),u.id).run();
    else{
      const id=Number(payload.id);
      if(!Number.isSafeInteger(id)||id<1)return error("Notificação inválida.");
      await db.prepare("UPDATE notificacoes SET lida_em=? WHERE id=? AND usuario_id=? AND lida_em IS NULL").bind(now(),id,u.id).run();
    }
    return respond({ok:true});
  }
  if(path==="/api/identity/name"&&method==="POST"){
    if(u&&(u.must_change_password||!u.login))return error("Crie sua senha definitiva antes de editar seu perfil.",403);
    return rename(req,env,u);
  }
  if(path.startsWith("/api/member/")&&u&&(u.must_change_password||!u.login))return error("Crie sua senha definitiva antes de usar as retiradas.",403);
  if(path==="/api/member/withdraw"&&method==="POST")return withdraw(req,env,u);
  if((path==="/api/member/return"||path==="/api/my/return")&&method==="POST")return memberReturn(req,env,u);
  if(path==="/api/member/history"&&method==="GET"){
    if(!u||u.papel!=="petiano")return error("Acesso reservado aos PETianos.",403);
    return listMine(db,u);
  }
  return error("Rota inválida.",404);
}

export async function currentIdentity(req,db){return loggedIn(req,db);}
