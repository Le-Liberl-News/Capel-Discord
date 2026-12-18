// The announcement of the Sky SC patch's release (2026-12-18, 18:00 in Paris), in the announcements channel with an
// @everyone.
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
// Now one of the posts of /annonce (utils/scheduledAnnouncements.js), to be seen and changed there: moved once, unless it
// was already posted by this module before.
async function moveScReleaseAnnouncement({client,store,service}){
 const state=store.load()||{};
 if(state.message||state.moved)return null;
 const channel=await client.channels.fetch(ANNOUNCEMENTS);
 const post=service.add({key:'sc-release-20261218',text:text(channel.guildId),at:RELEASE_AT,image:{path:IMAGE,name:'patch-sc-disponible.png'}});
 state.moved=post?post.id:true;store.save(state);
 return post;
}
function scheduleScReleaseMove(options){
 const run=()=>moveScReleaseAnnouncement(options).catch(error=>{console.error('Annonce de SC non déplacée :',error.code||error.status||error.message);setTimeout(run,30000).unref();});
 if(options.client.isReady())run();else options.client.once('clientReady',run);
}
module.exports={RELEASE_AT,ANNOUNCEMENTS,INSTALLERS,IMAGE,text,moveScReleaseAnnouncement,scheduleScReleaseMove};
