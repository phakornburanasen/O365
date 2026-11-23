# แผนปรับระบบ Login เป็น Go + AD + SQL Server

## Summary
- แยกงาน `login/logout/auto-login via action` ออกจาก Flask เดิม ไปเป็น Go service ใหม่ในโฟลเดอร์ `c:\inetpub\wwwroot\O365\backend_login`
- ให้ frontend เรียก Go login service ที่พอร์ต `5400` โดยตรงเฉพาะ flow login ส่วน API อื่นของระบบยังคงใช้ backend เดิมที่พอร์ต `5000`
- ใช้แนวทางและโครง config/build จากโปรเจกต์อ้างอิง `c:\Dev\Adobe\backend_login` โดยปรับ `SystemCode` เป็น `O365-Management`, พอร์ตเป็น `5400`, และชี้ SQL Server `10.0.32.165`
- รองรับ 2 โหมด:
  1. login ด้วย `username + password AD`
  2. login ผ่านลิงก์ `?action=...` แบบ auto login ทันทีโดยไม่ต้องกรอก password
- ให้ navbar แสดง `displayName` จาก API `http://10.0.32.71:23007/api/userinfo/{username}` ผ่านผลลัพธ์จาก Go login service

## Current State Analysis

### โครงปัจจุบัน
- frontend อยู่ใน `c:\inetpub\wwwroot\O365\frontend`
- backend หลัก (Flask) อยู่ใน `c:\inetpub\wwwroot\O365\backend`
- โฟลเดอร์ `c:\inetpub\wwwroot\O365\backend_login` มีอยู่แล้ว แต่ปัจจุบันว่าง

### Login ปัจจุบัน
- หน้า login ปัจจุบันอยู่ที่ `c:\inetpub\wwwroot\O365\frontend\src\components\Login.jsx`
  - บังคับกรอก `username/password`
  - ยังไม่มี flow สำหรับ `action` query string
- flow หลักของแอปอยู่ที่ `c:\inetpub\wwwroot\O365\frontend\src\App.jsx`
  - `handleLogin()` ยิงไป `POST ${API_BASE}/api/login`
  - เก็บ user ลง `localStorage` key `o365_user`
  - ใช้ค่า `display` ที่ได้จาก response ไปแสดงบน navbar/component ต่าง ๆ
- config API ปัจจุบันอยู่ที่ `c:\inetpub\wwwroot\O365\frontend\src\config.js`
  - มีเพียง `API_BASE` ตัวเดียว ใช้กับทุก backend

### Backend ปัจจุบัน
- login เดิมอยู่ใน `c:\inetpub\wwwroot\O365\backend\app.py`
  - ใช้ PostgreSQL table `users_login`
  - มี `/api/login` และ `/api/logout`
- backend หลักยังจำเป็นกับ API อื่นของระบบ จึงไม่ควรรื้อหรือย้ายทั้งระบบ

### โปรเจกต์อ้างอิงที่ใช้เป็นต้นแบบ
- `c:\Dev\Adobe\backend_login\main.go`
  - มี AD/LDAP auth
  - มี SQL Server permission check กับ `dbo.SystemUserPermissions`
  - มี `action` base64 login
  - มี user info lookup ไปที่ API ภายนอก
  - มี CORS, `/api/login`, `/api/logout`, `/health`
- `c:\Dev\Adobe\backend_login\build.bat`
  - build Windows และ Linux ได้

## Assumptions & Decisions
- ใช้รูปแบบแยก backend login เป็น Go service ที่พอร์ต `5400` โดย frontend จะเรียกตรงไปยัง service นี้
- หน้า `/O365/` ถ้ามี `?action=...` จะทำ auto login ทันที
- ถ้า auto login ไม่ผ่าน ให้ fallback ไปหน้า login ปกติพร้อมแสดง error
- navbar จะยังอ่านค่าจาก `user.display` เหมือนเดิม แต่ค่าดังกล่าวจะมาจาก Go service แทน
- backend Flask เดิมยังคงอยู่สำหรับ API อื่นทั้งหมด และจะคง `/api/login` เดิมไว้แบบไม่ใช้ใน frontend ใหม่ เพื่อลดผลกระทบ
- โครง env/LDAP/SQL Server จะอิง reference project เพื่อให้ deploy Linux/Windows สอดคล้องกัน

## Proposed Changes

### 1) สร้าง Go login service ใหม่

#### ไฟล์
- `c:\inetpub\wwwroot\O365\backend_login\main.go`
- `c:\inetpub\wwwroot\O365\backend_login\go.mod`
- `c:\inetpub\wwwroot\O365\backend_login\go.sum`
- `c:\inetpub\wwwroot\O365\backend_login\.env.example`
- `c:\inetpub\wwwroot\O365\backend_login\build.bat`

#### What / Why / How
- ย้าย logic login ไปอยู่ใน Go service ใหม่ เพื่อให้:
  - เช็ค AD/LDAP credential
  - เช็คสิทธิ์ใน SQL Server `MNG_login`
  - รองรับ `action`-based auto login
  - ดึง `displayName` จาก userinfo API
- ยึดโครงจาก `c:\Dev\Adobe\backend_login\main.go` แล้วปรับ:
  - `const systemCode = "O365-Management"`
  - default port จาก `5205` เป็น `5400`
  - default SQL Server:
    - host `10.0.32.165`
    - user `iot`
    - password `shop#floor`
    - database `MNG_login`
  - default user info API เป็น `http://10.0.32.71:23007/api/userinfo`
- API ที่ต้องมี:
  - `POST /api/login`
  - `POST /api/logout`
  - `GET /health`
- request body ที่รองรับ:
  - password login:
    ```json
    {
      "username": "T9058",
      "SystemCode": "O365-Management",
      "password": "AD password"
    }
    ```
  - action login:
    ```json
    {
      "action": "<base64>",
      "SystemCode": "O365-Management"
    }
    ```
- permission check ใช้ SQL:
  ```sql
  SELECT Active
  FROM dbo.SystemUserPermissions
  WHERE Username = @Username
    AND SystemCode = 'O365-Management'
    AND Active = 1;
  ```
- response จะส่ง `username`, `displayName`, `role`
  - frontend จะ map `displayName` -> `display`

### 2) เพิ่ม frontend config สำหรับแยก Login API ออกจาก API หลัก

#### ไฟล์
- `c:\inetpub\wwwroot\O365\frontend\src\config.js`

#### What / Why / How
- ปัจจุบันมีเพียง `API_BASE` ตัวเดียว ซึ่งใช้กับ backend หลักทั้งหมด
- เพิ่ม config ใหม่ เช่น `LOGIN_API_BASE`
  - `API_BASE` คงไว้สำหรับ Flask ที่ `:5000`
  - `LOGIN_API_BASE` ใช้สำหรับ Go login service ที่ `:5400`
- ใช้ Vite env ได้ และมี fallback ตาม host ปัจจุบัน

### 3) ปรับ flow login หลักของ frontend ให้เรียก Go service

#### ไฟล์
- `c:\inetpub\wwwroot\O365\frontend\src\App.jsx`

#### What / Why / How
- เปลี่ยน `handleLogin()` ให้เรียก `POST ${LOGIN_API_BASE}/api/login`
- request body ต้องส่ง:
  - `username`
  - `SystemCode: "O365-Management"`
  - `password`
- map response จาก Go:
  - `username` -> `username`
  - `displayName` -> `display`
  - `role` -> `role`
- `handleLogout()` ให้ยิงไป `POST ${LOGIN_API_BASE}/api/logout` เพื่อให้ flow login/logout อยู่ฝั่งเดียวกัน
- เพิ่ม effect สำหรับอ่าน query string `action`
  - ถ้า user ยังไม่ login และมี `action`:
    - เรียก `POST ${LOGIN_API_BASE}/api/login`
    - body ส่ง `{ action, SystemCode: "O365-Management" }`
    - ถ้าสำเร็จ: set user, redirect ไป `#Dashboard`
    - ถ้าไม่สำเร็จ: ค้างที่หน้า login และเก็บข้อความ error แสดงให้ผู้ใช้
- หลัง auto login สำเร็จ ควรล้าง query string `action` ออกจาก URL เพื่อไม่ให้ยิงซ้ำตอน refresh

### 4) ปรับหน้า Login ให้รองรับทั้ง normal login และ action error state

#### ไฟล์
- `c:\inetpub\wwwroot\O365\frontend\src\components\Login.jsx`

#### What / Why / How
- คง UI เดิมเป็นหลัก
- รองรับการรับ error จาก parent สำหรับกรณี auto login ผ่าน `action` ไม่สำเร็จ
- ระหว่างมี auto login:
  - แสดง loading state แทนการให้ user งงว่าระบบยังไม่ตอบสนอง
- password login ยังคงใช้งานเหมือนเดิม

### 5) ไม่แก้ API อื่นของ Flask แต่ทำให้ขอบเขต login ชัดเจน

#### ไฟล์
- `c:\inetpub\wwwroot\O365\backend\app.py`

#### What / Why / How
- ไม่เปลี่ยน business API อื่นของ Flask
- ไม่รื้อ PostgreSQL connection ของ backend หลัก
- ถ้าจำเป็น ให้คง login route เดิมไว้แต่ frontend จะไม่เรียกแล้ว
- ไม่ย้าย report/settings/licenses API ไป Go

### 6) เพิ่มไฟล์ตัวอย่าง config สำหรับ deploy

#### ไฟล์
- `c:\inetpub\wwwroot\O365\backend_login\.env.example`

#### What / Why / How
- ใส่ตัวแปรสำหรับ:
  - `PORT=5400`
  - SQL Server MNG login
  - LDAP/AD
  - userinfo API
  - allowed CORS origin
- ยึดชื่อ env จาก reference project เพื่อให้ย้ายขึ้น Linux ได้ตรงไปตรงมา

### 7) เพิ่ม build script สำหรับ Windows และ Linux

#### ไฟล์
- `c:\inetpub\wwwroot\O365\backend_login\build.bat`

#### What / Why / How
- ใช้โครงเดียวกับ reference project
- output:
  - `dist\windows\backend_login.exe`
  - `dist\linux\backend_login`
- copy `.env` / `.env.example`
- generate startup script สำหรับ Windows และ Linux

## Data Flow (หลังแก้ไข)

### Password Login
1. user กรอก username/password ที่ `Login.jsx`
2. `App.jsx` ส่ง `POST` ไป `LOGIN_API_BASE/api/login`
3. Go service:
   - normalize username
   - bind AD/LDAP ด้วย password
   - query SQL Server `dbo.SystemUserPermissions`
   - call userinfo API เพื่อหา `displayName`
4. frontend รับ response แล้วเก็บ `o365_user` ใน localStorage
5. navbar/component ต่าง ๆ แสดง `user.display`

### Action Auto Login
1. user เปิด `/O365/?action=<base64>`
2. `App.jsx` ตรวจพบ `action` query param
3. ส่ง `POST` ไป `LOGIN_API_BASE/api/login` พร้อม `{ action, SystemCode }`
4. Go service:
   - decode base64
   - parse `username`, `SystemCode`, `active`
   - check permission ใน SQL Server
   - ดึง `displayName` จาก userinfo API
5. ถ้าผ่าน ให้ login ทันทีและล้าง `action` ออกจาก URL
6. ถ้าไม่ผ่าน ให้กลับหน้า login พร้อมข้อความ error

## Edge Cases / Failure Modes
- AD/LDAP config ไม่ครบ -> return `503` พร้อมข้อความ service unavailable
- SQL Server เชื่อมไม่ได้ -> return `503/500` พร้อมข้อความชัดเจน
- `action` decode ไม่ได้หรือค่าไม่ครบ -> return `400`
- `SystemCode` ไม่ตรง `O365-Management` -> return `400`
- user ผ่าน AD แต่ไม่มี permission row -> return `403`
- userinfo API ล่ม -> fallback ใช้ username เป็น displayName
- refresh หน้าเว็บหลัง login -> hydrate จาก localStorage ได้เหมือนเดิม
- มี `action` query string แต่ user login อยู่แล้ว -> ไม่ควร override session ปัจจุบันโดยอัตโนมัติ

## Testing + Acceptance Criteria

### Backend Go
- build ผ่านทั้ง Windows และ Linux จาก `backend_login\build.bat`
- `GET /health` ตอบ `200`
- `POST /api/login` ด้วย AD password:
  - credential ถูก + มีสิทธิ์ -> `200`
  - credential ผิด -> `401`
  - ไม่มีสิทธิ์ -> `403`
- `POST /api/login` ด้วย `action`:
  - token ถูก + active=1 + สิทธิ์ถูก -> `200`
  - token ผิดรูปแบบ -> `400`
  - ไม่มีสิทธิ์ -> `403`

### Frontend
- login ปกติด้วย form สำเร็จและเข้า dashboard ได้
- auto login ผ่าน `/O365/?action=...` สำเร็จโดยไม่ต้องกรอก password
- auto login fail แล้วกลับหน้า login พร้อม error
- navbar แสดง `displayName` ที่มาจาก userinfo API
- API อื่นของระบบ (dashboard, reports, settings, file manager) ยังเรียก backend เดิมที่ `5000`

## Verification Steps
1. ตรวจว่ามีไฟล์ใหม่ใน `backend_login` ครบ:
   - `main.go`
   - `go.mod`
   - `go.sum`
   - `.env.example`
   - `build.bat`
2. รัน `go build` หรือ `build.bat` ให้ผ่าน
3. รันทดสอบ Go service ที่พอร์ต `5400`
4. ตรวจ endpoint:
   - `GET http://localhost:5400/health`
   - `POST http://localhost:5400/api/login`
5. build frontend
6. ทดสอบหน้า login:
   - password login
   - action auto login
7. ทดสอบว่า API อื่นยังไป `5000` และ login ไป `5400`

## Out of Scope
- ไม่ย้าย API ระบบอื่นจาก Flask ไป Go
- ไม่เปลี่ยน schema ฐานข้อมูลหลักของระบบ O365
- ไม่ปรับ redesign หน้า login นอกเหนือจากสิ่งที่จำเป็นกับ flow ใหม่
- ไม่ทำ reverse proxy/nginx/service file สำหรับ Linux ในรอบนี้ เว้นแต่จำเป็นต่อการรันขั้นต่ำ
