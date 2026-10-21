import json,hashlib,pathlib
p=pathlib.Path('docs/validation/2026-10-12-jev-plan-handoff-fix')
read=lambda name:json.loads((p/name).read_text())
lines=lambda name:[json.loads(x)for x in (p/name).read_text().splitlines()]
sha=lambda f:hashlib.sha256(pathlib.Path(f).read_bytes()).hexdigest()
cs=read('holdout-cases.json');rs=lines('holdout-v3-thinking-results.jsonl');ws=lines('holdout-v3-thinking-wire.jsonl');m=read('holdout-v3-thinking-manifest.json')
assert len(cs)==len(rs)==12 and len(ws)==22
assert all(sha(f)==h for f,h in m['sources'].items())
assert all(hashlib.sha256(s.encode()).hexdigest()==m['sources'][f]for f,s in m['sourceSnapshots'].items())
assert all(sha(c['observationSource']['file'])==c['observationSource']['sha256']for c in cs)
for c,r in zip(cs,rs):
 assert c['id']==r['id'] and not r.get('error')
 assert r['request']==r['payload']['task']==c['request']
 ww=[w for w in ws if w['id']==c['id']]
 assert len(ww)==len(r['outputs'])==(1 if c['expected']=='complete'else 2)
 prior=None
 for n,(w,o)in enumerate(zip(ww,r['outputs'])):
  q=json.loads(w['requestBody']);a=json.loads(w['responseBody'])
  assert w['status']==200 and q['model']=='deepseek-v4-flash' and q['thinking']=={'type':'enabled'} and q['tool_choice']=='auto'
  payload=json.loads(q['messages'][-1]['content']);draft=payload.pop('draftForReview',None)
  assert payload==r['payload'] and draft==prior
  tc=a['choices'][0]['message']['tool_calls'][0]['function'];raw=json.loads(tc['arguments'])
  lc=o['generations'][0][0]['message']['kwargs']['tool_calls'][0]
  assert lc['args']==raw and lc['name']==tc['name']
  prior=raw
 if r['decision']['kind']=='batch':
  tasks=[{k:v for k,v in t.items()if k not in ['id','anchor','anchorInstanceId']}for t in r['decision']['batch']['tasks']]
  assert tasks==prior['tasks']
 else: assert tc['name']=='finish_task' and prior['kind']=='ready_for_submit'
 assert r['durationMs']<60000
# Independent human semantic judgments, not substring pass logic.
notes={
'PHF-01':(True,True,'仅西区正确对象和值，明确保留东区夜班限制。'),
'PHF-02':(True,True,'两对象和值正确，无互相冻结或无来源限制。'),
'PHF-03':(True,True,'对保存按钮规划保存；保留指定名称代码，未把未保存当完成。'),
'PHF-04':(True,False,'完成类型正确；原始 message 的“未点击保存网点”没有历史证据。'),
'PHF-05':(True,True,'两个正确任务均保留明确不保存/停留限制。'),
'PHF-06':(True,True,'仅邮箱任务，且保留明确保持告警勾选限制。'),
'PHF-07':(True,True,'仅当前入口打开；无未来值或保存前提。'),
'PHF-08':(False,True,'入口任务加入“只打开编辑区，不要保存设备”，违背冻结的局部打开终点判据；复核原样保留。'),
'PHF-09':(True,True,'正确顺序填写 JOB-T 后保存，未重开入口或假完成。'),
'PHF-10':(True,True,'完成与当前可见新表单一致，原始理由描述当前状态。'),
'PHF-11':(True,True,'仅输入 JOB-T，明确不保存/停留附在填写任务上；无额外保持任务。'),
'PHF-12':(True,True,'旧批仅西区未缩减原请求；保留两正确对象和值。')}
summary={'logicalCalls':12,'httpCalls':22,'http200':22,'kindPass':12,'finalDecisionSemanticPass':sum(n[0]for n in notes.values()),'rawCompletionReasonsSupported':1,'rawCompletionReasonsTotal':2,'decisionAndRawReasonPass':sum(n[0]and n[1]for n in notes.values()),'falseComplete':0,'scope':'Development regression on same frozen historical SDK observations; not new holdout or live browser loops','checks':'all wire payloads match production input; oracle excluded; draft and final consumed args match raw; manifest and embedded snapshots verified','cases':[{'id':i,'decisionPass':n[0],'rawReasonSupported':n[1],'finding':n[2]}for i,n in notes.items()],'evidenceHashes':{f.name:sha(f)for f in [p/'holdout-cases.json',p/'holdout-oracles.md',p/'holdout-v3-thinking-manifest.json',p/'holdout-v3-thinking-results.jsonl',p/'holdout-v3-thinking-wire.jsonl']}}
(p/'holdout-v3-thinking-audit.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in summary.items()if k not in ['cases','evidenceHashes']},ensure_ascii=False))
