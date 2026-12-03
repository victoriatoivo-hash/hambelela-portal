"""Run the real endpoint against disposable SQLite records, never production orders."""
from pathlib import Path
from tempfile import TemporaryDirectory
import http.client,json,shutil,socket,sqlite3,subprocess,time
root=Path(__file__).resolve().parent
with TemporaryDirectory() as folder:
    p=Path(folder);(p/'shared').mkdir();shutil.copy(root/'pos-order-bin.php',p)
    (p/'config.php').write_text('<?php')
    (p/'shared/pos-identity.php').write_text("""<?php
function pos_identity_session($db,$token,$now){if(!in_array($token,['owner','packer','frontdesk','marketing','employee'],true))throw new RuntimeException;return ['employee_id'=>7];}
function pos_identity_employee($db,$id){return ['full_name'=>'Fixture employee'];}
""")
    (p/'shared/database.php').write_text("""<?php
class FixturePDO extends PDO {
 function __construct(){parent::__construct('sqlite:'.__DIR__.'/fixture.sqlite');$this->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);$this->sqliteCreateFunction('NOW',fn()=>'2026-12-03 12:00:00');}
 function prepare(string $sql,array $opts=[]): PDOStatement|false{return parent::prepare(str_replace(' FOR UPDATE','',$sql),$opts);}
}
function db(){return new FixturePDO;}
""")
    db=sqlite3.connect(p/'shared/fixture.sqlite')
    db.execute('CREATE TABLE ops_orders(id INTEGER PRIMARY KEY,woo_order_id INTEGER,deleted_at TEXT,deleted_by INTEGER,delete_reason TEXT,updated_at TEXT,total_amount INTEGER,status TEXT)')
    db.execute('CREATE TABLE ops_activity_logs(employee_id INTEGER,action TEXT,entity_type TEXT,entity_id INTEGER,metadata TEXT,ip_address TEXT)')
    for n in range(1,9):db.execute("INSERT INTO ops_orders(id,woo_order_id,total_amount,status) VALUES(?,?,125,'packed')",(n,n))
    db.execute("INSERT INTO ops_orders(id,woo_order_id,total_amount,status) VALUES(99,1,125,'packed')")
    db.execute("UPDATE ops_orders SET deleted_at='old',deleted_by=9,delete_reason='manual deletion' WHERE id=8")
    db.commit()
    sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
    proc=subprocess.Popen(['php','-S',f'127.0.0.1:{port}','-t',folder],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def call(op='prepare',n=1,token='employee',tag='a'*32,method='POST'):
        c=http.client.HTTPConnection('127.0.0.1',port,timeout=4)
        c.request(method,'/pos-order-bin.php',json.dumps(dict(operation=op,order_id=n,token=token,tag=tag)),{'Content-Type':'application/json'})
        r=c.getresponse();body=r.read();c.close();return r.status,json.loads(body) if body else {}
    try:
        for _ in range(100):
            try:
                if call('probe')[0]==200:break
            except ConnectionRefusedError:time.sleep(.03)
        assert call('probe')[1]['capability']=='pos_order_bin_v1'
        assert call(token='inactive')[0]==403 and call(method='GET')[0]==405
        assert call(n=0)[0]==409 and call(tag='invalid')[0]==409 and call('purge')[0]==409
        assert call(n=12345)[0]==409
        for n,token in enumerate(['owner','packer','frontdesk','marketing','employee'],1):assert call(n=n,token=token)[0]==200
        assert db.execute('SELECT COUNT(*) FROM ops_orders WHERE woo_order_id=1 AND deleted_at IS NULL').fetchone()[0]==0
        assert call()[1]['changed_ids']==[]
        assert db.execute('SELECT COUNT(*) FROM ops_activity_logs').fetchone()[0]==6
        assert call('rollback',tag='b'*32)[1]['changed_ids']==[]
        assert len(call('rollback')[1]['changed_ids'])==2
        assert db.execute('SELECT total_amount,status FROM ops_orders WHERE id=1').fetchone()==(125,'packed')
        assert call(n=8)[1]['changed_ids']==[] and call('rollback',n=8)[1]['changed_ids']==[]
        assert db.execute('SELECT delete_reason FROM ops_orders WHERE id=8').fetchone()[0]=='manual deletion'
        db.execute("CREATE TRIGGER fail_audit BEFORE INSERT ON ops_activity_logs BEGIN SELECT RAISE(FAIL,'fixture'); END");db.commit()
        assert call(n=6)[0]==403
        assert db.execute('SELECT deleted_at FROM ops_orders WHERE id=6').fetchone()[0] is None
        print('PASS portal: all employee roles, auth rejection, wrong requests, duplicate rows, idempotency, scoped rollback, audit failure atomicity, existing Bin preservation')
    finally:proc.terminate();proc.wait()
