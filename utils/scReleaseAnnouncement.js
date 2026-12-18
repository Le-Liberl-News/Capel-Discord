// The announcement of the Sky SC patch's release (2026-12-18, 18:00 in Paris), in the announcements channel with an
// @everyone, as the opening of Dolce Traccia was (utils/adventure/opening.js): posted once, at that time or as soon as
// the bot is back if it was down, never again after (its id in .runtime/sc-release-announcement.json, and a nonce).
const path=require('node:path');
const IMAGE=path.join(__dirname,'../rpg/data/annonces/sortie-sc.png');
const RELEASE_AT=Date.UTC(2026,11,18,17);
const ANNOUNCEMENTS='915557045774716969';
// The installers' message (posted by the site's webhook, app/DownloadsMessage.php), in its channel.
const INSTALLERS={channel:'1219535068121534505',message:'1573964663845294130'};
function text(guild){return `@everyone

Bonsoir à tous,

Le patch français de **Trails in the Sky SC** est disponible !

Pour l'installer, téléchargez notre installateur depuis [ce message](https://discord.com/channels/${guild}/${INSTALLERS.channel}/${INSTALLERS.message}), lancez-le, choisissez Trails in the Sky SC et laissez-vous guider.

En cas de problème, n'hésitez pas à nous décrire la situation dans le salon <#1218165356728684604>.

Bon jeu à tous !`;}
function createScReleaseAnnouncement({client,store,now=Date.now}){
 const state=store.load()||{};let running=false;
 return async function tick(){
  if(running||state.message||now()<RELEASE_AT||!client.isReady())return;
  running=true;
  try{
   const channel=await client.channels.fetch(ANNOUNCEMENTS);
   const sent=await channel.send({content:text(channel.guildId),files:[{attachment:IMAGE,name:'patch-sc-disponible.png'}],allowedMentions:{parse:['everyone']},nonce:'sc-release-20261218',enforceNonce:true});
   state.message=sent.id;store.save(state);
  }finally{running=false;}
 };
}
function scheduleScReleaseAnnouncement(options){
 let retryAt=0;
 const tick=createScReleaseAnnouncement(options),run=()=>{if(Date.now()<retryAt)return;return tick().catch(error=>{retryAt=Date.now()+30000;console.error('Annonce de la sortie de SC impossible :',error.code||error.status||'erreur');});};
 options.client.once('clientReady',run);
 const timer=setInterval(run,1000);timer.unref();return timer;
}
module.exports={RELEASE_AT,ANNOUNCEMENTS,INSTALLERS,text,createScReleaseAnnouncement,scheduleScReleaseAnnouncement};
