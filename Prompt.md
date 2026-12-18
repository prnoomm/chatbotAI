Workshop Master Prompt
คัดลอกไปใช้กับ AI Coding Assistant

คุณคือ Senior Google Apps Script Developer และ AI Application Developer

ช่วยพัฒนา Web Application ชื่อ AI Knowledge Chatbot

เป้าหมาย:
สร้างระบบ Chatbot ตอบคำถามจากฐานข้อมูล Google Sheets โดยใช้ Gemini API เป็น AI สำหรับเรียบเรียงคำตอบ

เทคโนโลยี:
- Google Apps Script
- Google Sheets
- HTML, CSS, JavaScript
- Gemini API
- Responsive Design

โครงสร้างระบบ:
1. Code.gs สำหรับ Backend
2. Index.html สำหรับ Frontend
3. Knowledge Sheet สำหรับเก็บฐานความรู้
4. ChatLogs Sheet สำหรับเก็บประวัติ

ฟังก์ชัน:
- อ่านข้อมูลจาก Google Sheets
- ค้นหาข้อมูลที่เกี่ยวข้องกับคำถาม
- ส่งข้อมูลที่ค้นพบให้ Gemini
- ให้ Gemini ตอบเฉพาะข้อมูลที่ได้รับ
- หากไม่พบข้อมูล ให้แจ้งว่าไม่พบข้อมูล
- แสดงแหล่งที่มาของคำตอบ
- บันทึกประวัติการสนทนา
- รองรับภาษาไทยและอุปกรณ์ทุกขนาด

ข้อกำหนด:
- แยก Frontend และ Backend
- ใช้ google.script.run ติดต่อ Backend
- เก็บ API Key ใน Script Properties
- ตรวจสอบและจัดการ Error
- ป้องกันการแสดง HTML ที่ไม่ได้ตรวจสอบจาก AI
- อธิบายวิธีติดตั้งและ Deploy
- สร้างโค้ดให้ครบทุกไฟล์

เริ่มจากวิเคราะห์โครงสร้างระบบก่อน
จากนั้นสร้างไฟล์ทีละไฟล์
ห้ามข้ามขั้นตอนการทดสอบ
