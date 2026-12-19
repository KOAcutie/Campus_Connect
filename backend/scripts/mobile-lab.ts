// Run from backend with CAMPUS_DB set to data/mobile.sqlite.
import {randomBytes} from 'node:crypto'
import {createUser} from '../src/accounts.ts'
import {database} from '../src/db.ts'
import {resolve} from 'node:path'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const db=resolve('data/mobile.sqlite')
if(process.env.VERCEL || process.env.CAMPUS_STORAGE==="turso")throw Error("Local database required");
process.env.CAMPUS_DB=db
const store= await database()
const path=resolve('data/mobile-credentials.json')
const accounts=[
 {name:'Campus Admin',role:'admin',extension:'9001',email:'admin@campus.test'},
 {name:'Student',role:'student',extension:'1001',email:'student@campus.test'},
 {name:'IT Support',role:'agent',extension:'2001',email:'support@campus.test'},
 {name:'Network Support',role:'agent',extension:'2002',email:'network@campus.test'}
]
if(!existsSync(path)){
 if(await store.prepare('SELECT id FROM users LIMIT 1').get())throw Error('Existing users found. No changes made.')
 writeFileSync(path,JSON.stringify(accounts.map(a=>({...a,password:randomBytes(15).toString('base64url')})),null,2),{flag:'wx',mode:0o600})
}
const rows=JSON.parse(readFileSync(path,'utf8'))
for(const row of rows){
 if(!await store.prepare('SELECT id FROM users WHERE email=?').get(row.email))await createUser(row)
}
console.log('Mobile lab accounts ready. Open data/mobile-credentials.json privately for login details.')
