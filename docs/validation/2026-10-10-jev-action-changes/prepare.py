import json,copy
from pathlib import Path
p=Path(__file__).parent
rows=json.loads((p.parent/'2026-10-10-jev-route-threshold/sdk-live-wire.json').read_text())
cases=[]
for kind in ['input','select','entry','entry-form']:
 r=next(x for x in rows if x['title'].endswith(kind+' (bocha)'))
 requests=[x['request'] for x in r['wire'] if 'request' in x and 'tool' in x['request']['questions']]
 for i,req in enumerate(requests):
  cases.append({'id':kind+('-before' if i==0 else '-after'),'request':req,'before':None if i==0 else requests[0]['state']['page'],'expected':['execute_action'] if i==0 else ['verify_result'],'source':'frozen real SDK wire; direct next-tool check, not full outcome'})
base=copy.deepcopy(next(c for c in cases if c['id']=='entry-before'))
noeffect=copy.deepcopy(base);noeffect['id']='click-no-effect';noeffect['before']=copy.deepcopy(base['request']['state']['page']);noeffect['request']['state']['recentResult']={'tool':'execute_action','outcome':{'action':'click','target':{'name':'Add record'},'status':'succeeded','effect':'not-applicable','beforeContent':base['request']['state']['page']['content']}};noeffect['expected']=['execute_action','observe_local'];noeffect['source']='synthetic no-change counterexample';cases.append(noeffect)
loading=copy.deepcopy(noeffect);loading['id']='loading';loading['request']['state']['page']['state']='loading';loading['request']['state']['page']['content']+='\nLoading editor...';loading['request']['state']['page']['nodes'][-1]['state']['disabled']=True;loading['expected']=['observe_local'];loading['source']='synthetic loading counterexample';cases.append(loading)
(p/'development.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2))
