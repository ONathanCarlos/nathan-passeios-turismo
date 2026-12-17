"""Integration checks against this draft's local backend only. Never targets production."""
import os,json,urllib.request,urllib.error,hmac,hashlib,base64,time
BASE='http://127.0.0.1:8001'
key=os.environ['SUPABASE_SERVICE_ROLE_KEY']
def b64(data):return base64.urlsafe_b64encode(data).decode().rstrip('=')
payload=b64(json.dumps({'exp':int(time.time()*1000)+600000}).encode())
token=payload+'.'+b64(hmac.new(('admin-auth:'+key).encode(),payload.encode(),hashlib.sha256).digest())
def request(path,body,admin=False,service=False):
 headers={'Content-Type':'application/json'}
 if service:headers.update({'apikey':key,'Authorization':'Bearer '+key})
 if admin:body={**body,'token':token}
 req=urllib.request.Request(BASE+path,data=json.dumps(body).encode(),headers=headers)
 try:
  with urllib.request.urlopen(req) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:return e.code,json.load(e)
def avail(date):
 status,body=request('/functions/v1/tour-availability',{'date':date});assert status==200
 assert all(set(i)=={'tour_key','date','remaining'} for i in body['days'])
 return {i['tour_key']:i['remaining'] for i in body['days']}
def admin(body):
 status,data=request('/functions/v1/admin-data',body,admin=True)
 assert status==200,(status,data)
def review(seats):admin({'action':'review_day_occupancy','tour_key':'escuna','date':'2026-12-17','seats':seats})
ID='da000000-0000-4000-8000-000000000001'
def confirm(ok=True,adults=4):admin({'action':'confirm_seats','id':ID,'tour_key':'escuna','date':'2026-12-17','adults':adults,'children':0,'confirm':ok})
assert avail('2026-12-17')['escuna']==44 # two groups: 4 adults + 1 adult + 1 free child; pending and legacy excluded
print('OK grupos + criança embarcada: 6 = 44; pendentes e legado excluídos')
assert avail('2026-12-18')['escuna']==50
assert avail('2026-12-19')['escuna'] is None
print('OK data do passeio isolada; data não revisada sem saldo inventado')
review(19);assert avail('2026-12-17')['escuna']==25
review(20);assert avail('2026-12-17')['escuna']==24
review(44);assert avail('2026-12-17')['escuna']==0
review(0)
print('OK metade, abaixo da metade e zero')
confirm(False);assert avail('2026-12-17')['escuna']==48
confirm();assert avail('2026-12-17')['escuna']==44
admin({'action':'update_reserva_status','id':ID,'status':'pendente'})
assert avail('2026-12-17')['escuna']==48
admin({'action':'update_reserva_status','id':ID,'status':'concluida'})
assert avail('2026-12-17')['escuna']==48 # status alone cannot resurrect confirmation
confirm();assert avail('2026-12-17')['escuna']==44
print('OK reversão libera vagas; conclusão simples não ressuscita confirmação')
status,_=request('/functions/v1/admin-data',{'action':'confirm_seats','id':ID,'tour_key':'escuna','date':'2026-12-17','adults':4,'children':0,'confirm':True})
assert status==401
status,_=request('/functions/v1/tour-availability',{'date':'2026-02-30'});assert status==400
status,_=request('/functions/v1/admin-data',{'action':'confirm_seats','id':ID,'tour_key':'escuna','date':'2026-12-17','adults':49,'children':0,'confirm':True},admin=True);assert status==409
assert avail('2026-12-17')['escuna']==44
print('OK sem token 401; data inválida 400; capacidade excedida 409 sem alteração')
admin({'action':'confirm_seats','id':ID,'tour_key':'arraial','date':'2026-12-18','adults':4,'children':0,'confirm':True})
assert avail('2026-12-18')['arraial']==26
assert avail('2026-12-17')['arraial']==0
admin({'action':'confirm_seats','id':ID,'tour_key':'arraial','date':'2026-12-18','adults':0,'children':0,'confirm':False})
print('OK componente estruturado de pacote na sua própria data')
from concurrent.futures import ThreadPoolExecutor
review(43) # 49 seats already committed, one seat left
second='da000000-0000-4000-8000-000000000002'
def grow(reservation,adults,children):
 return request('/functions/v1/admin-data',{'action':'confirm_seats','id':reservation,'tour_key':'escuna','date':'2026-12-17','adults':adults,'children':children,'confirm':True},admin=True)[0]
try:
 with ThreadPoolExecutor(max_workers=2) as pool:
  results=list(pool.map(lambda args:grow(*args),[(ID,5,0),(second,2,1)]))
 assert sorted(results)==[200,409],results
 assert avail('2026-12-17')['escuna']==0
 print('OK concorrência: última vaga confirmada uma vez, sem ultrapassar capacidade')
finally:
 grow(ID,4,0);grow(second,1,1);review(0)
assert avail('2026-12-17')['escuna']==44
