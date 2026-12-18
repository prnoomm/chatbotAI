# เอกสารวิเคราะห์โครงสร้างระบบ คู่มือการติดตั้ง และการทดสอบ (External Web App Mode)
## โครงการ: AI Knowledge Chatbot (External Frontend + GAS REST API + Gemini API)

---

## 1. การวิเคราะห์โครงสร้างระบบแบบแยกส่วน (Decoupled Architecture)

เมื่อนำ `Index.html` ไปโฮสต์บน **Web App ภายนอก** (เช่น GitHub Pages, Vercel, Netlify, Firebase Hosting หรือเว็บเซิร์ฟเวอร์ขององค์กร) ระบบจะเปลี่ยนการสื่อสารจาก `google.script.run` มาเป็น **HTTP REST API (`fetch`)**

### 1.1 การจัดการ CORS สำหรับ Google Apps Script
* Google Apps Script ไม่รองรับคำขอแบบ `OPTIONS` (CORS Preflight) หาก Frontend ส่ง Header เป็น `Content-Type: application/json` เบราว์เซอร์จะติดปัญหา CORS ทันที
* **แนวทางแก้ไขในระบบนี้**: Frontend (`Index.html`) จะส่งข้อมูล JSON ด้วย `Content-Type: text/plain;charset=utf-8` และตั้งค่า `redirect: 'follow'` เพื่อให้เบราว์เซอร์ส่งเป็น Simple Request และรับข้อมูล JSON จาก `doPost(e)` ได้อย่างราบรื่น

---

## 2. ขั้นตอนการติดตั้งและ Deploy (แบบแยก Frontend / Backend)

### ส่วนที่ 1: Deploy Backend บน Google Apps Script
1. เปิดไฟล์ Google Sheets และไปที่ **ส่วนขยาย (Extensions)** > **Apps Script**
2. วางโค้ดทั้งหมดจากไฟล์ **`Code.gs`** ลงในตัวแก้ไข (ไม่จำเป็นต้องมีไฟล์ `Index.html` ใน Apps Script แล้ว)
3. ตั้งค่า **`GEMINI_API_KEY`** ในเมนู **Project Settings > Script Properties** และรันฟังก์ชัน **`setupDatabase`** เพื่อสร้างชีต `Knowledge` และ `ChatLogs`
4. กด **ทำให้ใช้งานได้ (Deploy)** > **การทำให้ใช้งานได้รายการใหม่ (New deployment)** > เลือก **เว็บแอป (Web app)**
   - **ดำเนินการในฐานะ (Execute as)**: `ฉัน (Me)`
   - **ผู้ที่มีสิทธิ์เข้าถึง (Who has access)**: **`ทุกคน (Anyone)`** *(จำเป็นต้องตั้งเป็น Anyone เพื่อให้เว็บภายนอกเรียก API ได้โดยไม่ติดหน้า Login ของ Google)*
5. คัดลอก **URL ของเว็บแอป (Web app URL)** ที่ลงท้ายด้วย `/exec` เก็บไว้

### ส่วนที่ 2: ตั้งค่าและอัปโหลด Frontend (`Index.html`)
1. เปิดไฟล์ **`Index.html`** ค้นหาบรรทัด:
   ```javascript
   const GAS_WEB_APP_URL = 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec';
   ```
2. นำ **Web app URL** ที่คัดลอกมาจากส่วนที่ 1 มาวางแทนที่
3. นำไฟล์ `Index.html` ไปอัปโหลดขึ้น Hosting ภายนอก (เช่น Vercel, Netlify, GitHub Pages) หรือเปิดทดสอบผ่าน Local Web Server (เช่น VS Code Live Server)

---

## 3. กรณีทดสอบเพิ่มเติมสำหรับ External Web App (Testing Checklist)

| รหัสทดสอบ | หัวข้อการทดสอบ | ขั้นตอนและข้อมูลทดสอบ | ผลลัพธ์ที่คาดหวัง |
| :--- | :--- | :--- | :--- |
| **TC-EXT-01** | **ตรวจสอบสถานะการเชื่อมต่อ API** | เปิดหน้า `Index.html` บนโดเมนภายนอก | แถบสถานะด้านบนเปลี่ยนเป็นสีเขียว `"เชื่อมต่อฐานความรู้ Google Sheets แล้ว"` และโหลดปุ่มหัวข้อแนะนำสำเร็จ |
| **TC-EXT-02** | **ทดสอบส่งคำถามข้ามโดเมน (CORS)** | พิมพ์คำถาม `"ลาพักร้อนได้กี่วัน"` แล้วกดส่ง | ไม่มี Error `CORS policy` ใน Console ของเบราว์เซอร์ และได้รับคำตอบพร้อมแหล่งอ้างอิงถูกต้อง |
| **TC-EXT-03** | **ตรวจสอบกรณีลืมใส่ URL** | ทดสอบเปิดหน้าเว็บโดยยังไม่แก้ `YOUR_DEPLOYMENT_ID` | แถบสถานะขึ้นสีแดง และแจ้งเตือนให้ตั้งค่า `GAS_WEB_APP_URL` อย่างชัดเจน |
