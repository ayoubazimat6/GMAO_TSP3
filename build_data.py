import json, re
from datetime import datetime
from openpyxl import load_workbook

E='/home/ubuntu/upload/Equipments_TSP3.xlsx'
D='/home/ubuntu/upload/Daily_Maintenance_Work_Report_TSP3.xlsx'
wb=load_workbook(E,data_only=True)
assets=[]
ws=wb['Equipments']
for r in range(4,ws.max_row+1):
    tag=ws.cell(r,5).value; typ=ws.cell(r,3).value
    if not tag or str(tag).strip() in ('_RESERVA_','') or not typ or str(typ).strip()=='RESERVA': continue
    # Brosses motorisées de nettoyage des convoyeurs (CA / G_CA_BC*) : jamais installées -> exclues
    if str(typ).strip().upper()=='CA' or re.search(r'_CA_?BC', str(tag).upper()): continue
    assets.append({
      'id':'EQ-'+str(int(ws.cell(r,1).value)) if isinstance(ws.cell(r,1).value,(int,float)) else 'EQ-'+str(r),
      'tag':str(tag).strip(),'area':str(ws.cell(r,2).value or '').strip(),'code':str(typ).strip(),
      'type':str(typ).strip(),'dato':str(ws.cell(r,4).value or '').strip(),
      'power':ws.cell(r,6).value if isinstance(ws.cell(r,6).value,(int,float)) else '',
      'name':str(ws.cell(r,7).value or typ).strip(),'addedBy':str(ws.cell(r,8).value or '').strip(),
      'zone':str(ws.cell(r,9).value or '').strip(),'datasheet':str(ws.cell(r,10).value or '').strip(),
      'definitive':bool(ws.cell(r,11).value),'class':'Equipment','state':'En service','criticality':'B'
    })
wi=wb['Instrumentation']
for r in range(3,wi.max_row+1):
    tag=wi.cell(r,4).value
    if not tag or str(tag).strip()=='': continue
    n=len(assets)+1
    fam=str(wi.cell(r,3).value or '').strip()
    assets.append({'id':'INS-'+str(int(wi.cell(r,1).value)) if isinstance(wi.cell(r,1).value,(int,float)) else 'INS-'+str(n),
      'tag':str(tag).strip(),'area':str(wi.cell(r,2).value or '').strip(),'code':fam,'type':'Instrumentation · '+fam,
      'dato':'','power':'','name':str(wi.cell(r,5).value or ('Instrument '+fam)).strip(),'addedBy':str(wi.cell(r,6).value or '').strip(),
      'zone':str(wi.cell(r,7).value or '').strip(),'datasheet':str(wi.cell(r,8).value or '').strip(),
      'definitive':True,'class':'Instrumentation','state':'En service','criticality':'B'})

history=[]
wd=load_workbook(D,data_only=True)
for ws in wd.worksheets:
    date=''; shift=''; report=''; prepared=''; supervisor=''; site='TSP3'
    for r in range(1,min(ws.max_row,10)+1):
        vals=[ws.cell(r,c).value for c in range(1,min(ws.max_column,10)+1)]
        for i,v in enumerate(vals):
            if v=='Report Date' and i+1<len(vals):
                x=vals[i+1]
                date=x.strftime('%Y-%m-%d') if isinstance(x,datetime) else str(x or '')
            if v=='Shift' and i+1<len(vals): shift=str(vals[i+1] or '')
            if v=='Report No.' and i+1<len(vals): report=str(vals[i+1] or '')
            if v=='Prepared by' and i+1<len(vals): prepared=str(vals[i+1] or '')
            if v=='Supervisor' and i+1<len(vals): supervisor=str(vals[i+1] or '')
    for r in range(1,ws.max_row+1):
        vals=[ws.cell(r,c).value for c in range(1,ws.max_column+1)]
        if any(str(v).strip()=='ID' for v in vals if v is not None):
            # use first 7+ columns after ID header; find indexes
            hdr=[str(v).strip() if v is not None else '' for v in vals]
            idx=hdr.index('ID');
            for rr in range(r+1,ws.max_row+1):
                row=[ws.cell(rr,c).value for c in range(1,ws.max_column+1)]
                if any(str(v).strip().startswith('SUPERVISOR REMARKS') for v in row if v is not None): break
                eid=row[idx] if idx<len(row) else None
                eq=row[idx+1] if idx+1<len(row) else None
                typ=row[idx+2] if idx+2<len(row) else None
                desc=row[idx+3] if idx+3<len(row) else None
                status=row[idx+4] if idx+4<len(row) else None
                follow=row[idx+5] if idx+5<len(row) else None
                if eq or desc:
                    history.append({'date':date,'shift':shift,'report':report,'prepared':prepared,'supervisor':supervisor,
                      'id':str(eid or '').strip(),'equipment':str(eq or '').strip(),'workType':str(typ or '').strip(),
                      'description':str(desc or '').strip(),'status':str(status or '').strip(),'followup':str(follow or '').strip(),'source':ws.title})
            break
# deduplicate blank/noise and cap history only for browser performance while retaining all unique content
hist=[]; seen=set()
for h in history:
    key=(h['date'],h['equipment'],h['description'],h['shift'])
    if (h['equipment'] or h['description']) and key not in seen:
        seen.add(key); hist.append(h)

out={'assets':assets,'history':hist,'meta':{'equipmentCount':sum(a['class']=='Equipment' for a in assets),'instrumentCount':sum(a['class']=='Instrumentation' for a in assets),'historyCount':len(hist),'sourceEquipment':'Equipments_TSP3.xlsx','sourceDaily':'Daily_Maintenance_Work_Report_TSP3.xlsx'}}
with open('/home/ubuntu/gmao_app/data.js','w',encoding='utf-8') as f:
    f.write('window.GMAO_IMPORT = ' + json.dumps(out,ensure_ascii=False,separators=(',',':')) + ';\n')
print(out['meta'])
