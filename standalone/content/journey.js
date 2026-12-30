(function(global){
  'use strict';
  const pending = new WeakSet();
  const readyChat = new WeakMap();
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const matches = (row, fields) => row && Object.keys(fields).every(k => Object.hasOwn(row,k) && String(row[k]??'')===String(fields[k]??''));
  // 操作描述：[表名, 从 1 起的内容行号（0 追加）, 变更列（null 删除）]。
  // shujuku 只有单行接口。逐笔核实；只对仍与本次写入相符的行作逆操作。
  async function commit(api, snapshot, host, changes) {
    if (!api?.exportTableAsJson) throw Error('尚未连接存档');
    if (pending.has(api)) throw Error('另一笔写入尚未完成，请刷新后再试');
    const boot=global.HmiStatusBoot || require('./statusbar-script').HmiStatusBoot;
    const read=()=>boot.normalizeSnapshot(api.exportTableAsJson()).byKey;
    const names=Object.fromEntries(Object.entries(boot.TABLE_SPECS).map(([k,v])=>[v.name,k]));
    const chat=()=>api.getTableHistoryContext?.()?.chatId;
    const id=chat();
    const checkChat=()=>{ if(id!==chat()) throw Error('聊天已切换，请回原档核对'); };
    const undo=[];
    pending.add(api);
    try {
      // 聊天重载时，SQLite 可能已导出快照，但尚未准备好接收第一笔写入。
      if(api.getTableHistoryContext && (id==null || id==='')) throw Error('尚未定位当前聊天，请等存档载入后再操作');
      if(host && id!=null && readyChat.get(host)!==id){
        if(!readyChat.has(host)){
          readyChat.set(host,null);
          host.onTablesChange?.(snap=>{ if(!snap.tableCount) readyChat.set(host,null); });
        }
        if(await api.refreshDataAndWorldbook()!==true) throw Error('写入前刷新失败，未执行操作');
        checkChat();
        readyChat.set(host,id);
      }
      const current=read();
      for(const key of Object.keys(boot.TABLE_SPECS)) {
        if(!equal(current[key],snapshot.byKey[key])) throw Error(boot.TABLE_SPECS[key].name+'已变化，请刷新后重试');
      }
      for(const [name,index,fields] of changes){
        checkChat();
        const key=names[name], before=current[key], row=before[index-1];
        const insert=index===0, remove=fields===null;
        const at=insert?before.length+1:index;
        if(!equal(read()[key],before)) throw Error(name+'已被其他操作修改');
        let result, failure;
        try {
          result=await (insert?api.insertRow(name,fields):remove?api.deleteRow(name,at):api.updateRow(name,at,fields));
        } catch(e){failure=e;}
        checkChat();
        const after=read()[key];
        const verified=remove ? after.length===before.length-1 && before.filter((_,i)=>i!==at-1).every((r,i)=>matches(after[i],business(r))) :
          after.length===before.length+(insert?1:0) && matches(after[at-1],fields);
        if(!equal(before,after)) undo.push({name,key,at,insert,remove,row,after,fields,before,verified});
        if(failure || !verified || !(insert ? result>0 : result===true)) throw Error(name+'第'+at+'行未确认：'+(failure?.message??result));
        current[key]=after;
      }
      if(await api.refreshDataAndWorldbook()===false) throw Error('数据库刷新失败');
      checkChat();
      const saved=read();
      for(const [name] of changes) if(!equal(saved[names[name]],current[names[name]])) throw Error(name+'刷新后回读不一致');
    } catch (e) {
      try {
        // 删除军团后只能追加补回，行号和顺序可能已变；不按旧行号撤回其他战损。
        let restoredArmy;
        for(const op of undo.reverse()){
          checkChat();
          const {name,key,at,insert,remove,row,after,fields,before,verified}=op;
          const reordered=key==='regiments' && restoredArmy;
          const live=read()[key];
          if(!verified || !equal(live,reordered || after)) throw Error(name+'已变化，不覆盖');
          let target=at;
          if(reordered && !remove){
            target=live.findIndex(r=>r.兵团名===after[at-1].兵团名)+1;
            if(!target) throw Error(name+'找不到原兵团');
          }
          const result=await (insert?api.deleteRow(name,target):remove?api.insertRow(name,business(row)):
            api.updateRow(name,target,Object.fromEntries(Object.keys(fields).map(k=>[k,row[k]]))));
          checkChat();
          const restored=read()[key];
          if(!(remove?result>0:result===true) || restored.length!==before.length) throw Error(name+'撤回未确认');
          if(key==='regiments' && (remove || reordered)){
            const army=new Map(restored.map(r=>[r.兵团名,r]));
            if(army.size!==before.length || !before.every(r=>matches(army.get(r.兵团名),business(r)))) throw Error(name+'撤回后军籍不符');
            restoredArmy=restored;
          } else if(!before.every((r,i)=>matches(restored[i],business(r)))) throw Error(name+'撤回未确认');
        }
        if(undo.length && await api.refreshDataAndWorldbook()===false) throw Error('撤回后刷新失败');
      } catch(rollback){throw Error(e.message+'；'+rollback.message+'，请核账，勿重复操作');}
      throw e;
    } finally {
      pending.delete(api);
      if(id===chat() && host?.refresh) await host.refresh();
    }
  }
  function business(row){ const {row_id,...data}=row; return data; }

  function resolveCheck(snapshot, command, random=Math.random, bonus=()=>0){
    const cmd=command.trim();
    if(cmd==='无') return '';
    if(cmd==='必成'||cmd==='必败') return cmd==='必成'?'行动成功':'行动失败';
    const m=/^(检定|对抗) (.+?) (\S+)(?: vs (.+?) (\S+))?(?: 难度=(困难|极难))?(?: 奖惩=(奖励1|惩罚1))?$/.exec(cmd);
    if(!m || (m[1]==='对抗')!==!!m[4]) throw Error('检定格式有误，请更新本轮行动建议');
    const b=snapshot.byKey, hero=b.protagonist[0]?.姓名;
    function value(who,skill){
      const name=who==='<user>'?hero:who;
      if(!name || (name!==hero && !b.characters.some(c=>c.姓名===name && c.在场状态==='在场'))) throw Error('检定对象不在场');
      const rows=b.skills.filter(s=>s.角色姓名===name && s.技能===skill);
      if(rows.length!==1 || !/^(?:[0-9]|[12][0-9]|30)$/.test(rows[0].数值)) throw Error(name+'的技能缺失、重复或超出范围，请核对才艺表');
      return Number(rows[0].数值);
    }
    const isHero=who=>who==='<user>'||who===hero;
    const target=Math.floor(value(m[2],m[3])/(m[6]==='困难'?2:m[6]==='极难'?5:1))+(isHero(m[2])?bonus(snapshot,m[3],!!m[4],false,m[7]==='惩罚1'):0);
    const opposed=m[4]?value(m[4],m[5])+(isHero(m[4])?bonus(snapshot,m[5],true,true,false):0):null;
    const die=()=>1+Math.floor(random()*30);
    let roll=die();
    if(m[7]) roll=(m[7]==='奖励1'?Math.min:Math.max)(roll,die());
    const margin=target-roll;
    const success=opposed===null ? margin>=0 : margin>opposed-die();
    return (opposed===null?'行动':'交锋')+(success?'成功':'失败');
  }
  const journey={commit,resolveCheck};
  global.HmiJourney=journey;
  if(typeof module!=='undefined') module.exports=journey;
})(typeof window!=='undefined'?window:globalThis);
