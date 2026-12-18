/**
 * ============================================================================
 * AI Knowledge Chatbot - Backend Service (Google Apps Script)
 * ============================================================================
 * หน้าที่หลัก:
 * 1. ให้บริการหน้าเว็บ Frontend (Index.html)
 * 2. อ่านและค้นหาข้อมูลจาก Google Sheets (ชีต Knowledge)
 * 3. เชื่อมต่อ Gemini API เพื่อเรียบเรียงคำตอบจากฐานความรู้เท่านั้น
 * 4. บันทึกประวัติการสนทนาลงชีต ChatLogs
 * ============================================================================
 */

const CONFIG = {
  KNOWLEDGE_SHEET: 'Knowledge',
  LOGS_SHEET: 'ChatLogs',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  MAX_CONTEXT_DOCS: 5,
  MIN_SCORE_THRESHOLD: 3.5,
  MAX_QUERY_LENGTH: 500
};

/**
 * สร้าง JSON Response มาตรฐานสำหรับส่งออกไปยัง Web App ภายนอก
 * @param {Object} data - ข้อมูลที่ต้องการแปลงเป็น JSON
 * @return {TextOutput}
 */
function createJsonOutput_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Entry point สำหรับ HTTP GET (ดึงคำถามแนะนำ หรือตรวจสอบสถานะ API)
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'status';

    if (action === 'suggestions') {
      const suggestions = getSuggestedQuestions();
      return createJsonOutput_({
        success: true,
        suggestions: suggestions
      });
    }

    return createJsonOutput_({
      success: true,
      message: 'AI Knowledge Chatbot API is online and ready.'
    });
  } catch (error) {
    console.error('doGet Error:', error);
    return createJsonOutput_({
      success: false,
      message: error.message || 'เกิดข้อผิดพลาดในการเรียกใช้ GET API'
    });
  }
}

/**
 * Entry point สำหรับ HTTP POST (รับคำถามจาก Frontend ภายนอก)
 * หมายเหตุ: Frontend จะส่งมาเป็น text/plain เพื่อหลีกเลี่ยง CORS Preflight (OPTIONS)
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonOutput_(
        createResponse_(false, 'ไม่พบข้อมูลคำขอ (Empty Request Body)', [], 'INVALID_REQUEST')
      );
    }

    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return createJsonOutput_(
        createResponse_(false, 'รูปแบบข้อมูล JSON ไม่ถูกต้อง', [], 'INVALID_JSON')
      );
    }

    const query = payload.query || '';
    const sessionId = payload.sessionId || 'external-web';
    const result = processUserQuery(query, sessionId);

    return createJsonOutput_(result);
  } catch (error) {
    console.error('doPost Error:', error);
    return createJsonOutput_(
      createResponse_(false, `เกิดข้อผิดพลาดที่เซิร์ฟเวอร์: ${error.message}`, [], 'SERVER_ERROR')
    );
  }
}

/**
 * ฟังก์ชันช่วยดึง Spreadsheet หลัก (รองรับทั้งแบบ Bound Script และ Standalone)
 */
function getTargetSpreadsheet_() {
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const sheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (sheetId) {
      ss = SpreadsheetApp.openById(sheetId);
    }
  }
  if (!ss) {
    throw new Error('ไม่พบไฟล์ Google Sheets กรุณาสร้างสคริปต์ผ่านเมนู Extensions > Apps Script ใน Google Sheets');
  }
  return ss;
}

/**
 * ฟังก์ชันสำหรับสร้างชีต Knowledge, ChatLogs และข้อมูลตัวอย่างอัตโนมัติ (รันครั้งแรกก่อนใช้งาน)
 */
function setupDatabase() {
  const ss = getTargetSpreadsheet_();

  // 1. สร้างชีต Knowledge
  let kbSheet = ss.getSheetByName(CONFIG.KNOWLEDGE_SHEET);
  if (!kbSheet) {
    kbSheet = ss.insertSheet(CONFIG.KNOWLEDGE_SHEET);
    const headers = ['ID', 'Category', 'Title', 'Keywords', 'Content', 'Source_Ref', 'Status'];
    kbSheet.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');

    const sampleData = [
      [
        'KB-001',
        'การบริหารงานบุคคล',
        'นโยบายการลาพักร้อนประจำปี',
        'ลาพักร้อน, วันลา, พักร้อน, สิทธิการลา, ล่วงหน้า',
        'พนักงานประจำที่ปฏิบัติงานครบ 1 ปีบริบูรณ์ มีสิทธิลาพักร้อนได้ 10 วันทำการต่อปี และสามารถสะสมวันลาพักร้อนที่เหลือไปใช้ในปีถัดไปได้ไม่เกิน 5 วัน ทั้งนี้ต้องยื่นใบลาล่วงหน้าอย่างน้อย 3 วันทำการผ่านระบบ HR Portal',
        'คู่มือพนักงาน พ.ศ. 2569 หมวดที่ 3 หน้า 14',
        'Active'
      ],
      [
        'KB-002',
        'การบริหารงานบุคคล',
        'ระเบียบการลาป่วยและการใช้ใบรับรองแพทย์',
        'ลาป่วย, ป่วย, ใบรับรองแพทย์, ไม่สบาย, หาหมอ',
        'พนักงานมีสิทธิลาป่วยได้ตามที่ป่วยจริง โดยได้รับค่าจ้างไม่เกิน 30 วันทำงานต่อปี หากลาป่วยติดต่อกันตั้งแต่ 3 วันทำงานขึ้นไป ต้องแนบใบรับรองแพทย์แผนปัจจุบันชั้นหนึ่งประกอบการยื่นใบลาในระบบภายใน 2 วันหลังจากกลับมาทำงาน',
        'คู่มือพนักงาน พ.ศ. 2569 หมวดที่ 3 หน้า 12',
        'Active'
      ],
      [
        'KB-003',
        'เทคโนโลยีสารสนเทศ (IT)',
        'วิธีแก้ไขกรณีลืมรหัสผ่านอีเมลและระบบภายใน',
        'ลืมรหัสผ่าน, รีเซ็ตรหัสผ่าน, อีเมล, เข้าไม่ได้, Password, ล็อกอิน',
        'หากลืมรหัสผ่านอีเมลองค์กรหรือระบบ SSO ให้ไปที่หน้าเว็บ password.company.co.th กดปุ่ม "ลืมรหัสผ่าน" และยืนยันตัวตนผ่านรหัส OTP ที่ส่งไปยังเบอร์โทรศัพท์ที่ลงทะเบียนไว้ หากไม่สามารถดำเนินการได้ ให้ติดต่อ IT Helpdesk โทร. 1234 หรือไลน์ @ithelpdesk ในเวลาทำการ 08:30 - 17:30 น.',
        'คู่มือความปลอดภัยไซเบอร์ IT-SOP-04',
        'Active'
      ],
      [
        'KB-004',
        'การเงินและสวัสดิการ',
        'การเบิกค่าเดินทางและค่าที่พักในการปฏิบัติงานต่างจังหวัด',
        'เบิกค่าเดินทาง, ค่าที่พัก, ต่างจังหวัด, ใบเสร็จ, เบิกเงิน, ค่าน้ำมัน',
        'การเดินทางไปปฏิบัติงานต่างจังหวัด สามารถเบิกค่าที่พักตามจริงได้ไม่เกินคืนละ 1,500 บาท และค่าเบี้ยเลี้ยงเหมาจ่ายวันละ 500 บาท สำหรับค่าน้ำมันรถส่วนตัวเบิกได้กิโลเมตรละ 4 บาท โดยต้องแนบใบเสร็จรับเงินฉบับจริงและรายงานการเดินทางส่งฝ่ายบัญชีภายใน 15 วันหลังเสร็จสิ้นภารกิจ',
        'ระเบียบการเงินและบัญชี FIN-2026-02',
        'Active'
      ]
    ];

    kbSheet.getRange(2, 1, sampleData.length, headers.length).setValues(sampleData);
    kbSheet.autoResizeColumns(1, headers.length);
  }

  // 2. สร้างชีต ChatLogs
  let logSheet = ss.getSheetByName(CONFIG.LOGS_SHEET);
  if (!logSheet) {
    logSheet = ss.insertSheet(CONFIG.LOGS_SHEET);
    const logHeaders = ['Timestamp', 'Session_ID', 'User_Question', 'AI_Answer', 'Sources_Used', 'Status'];
    logSheet.getRange(1, 1, 1, logHeaders.length)
      .setValues([logHeaders])
      .setFontWeight('bold')
      .setBackground('#0f766e')
      .setFontColor('#ffffff');
    logSheet.autoResizeColumns(1, logHeaders.length);
  }

  return 'ติดตั้งฐานข้อมูลและข้อมูลตัวอย่างเรียบร้อยแล้ว!';
}

/**
 * ดึงคำถามแนะนำเริ่มต้นจากฐานความรู้เพื่อแสดงเป็นปุ่มลัดบนหน้าเว็บ
 */
function getSuggestedQuestions() {
  try {
    const ss = getTargetSpreadsheet_();
    const sheet = ss.getSheetByName(CONFIG.KNOWLEDGE_SHEET);
    if (!sheet) return [];

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const suggestions = [];
    for (let i = 1; i < data.length; i++) {
      const title = String(data[i][2] || '').trim();
      const status = String(data[i][6] || '').trim().toLowerCase();
      if (title && status === 'active') {
        suggestions.push(title);
      }
      if (suggestions.length >= 4) break;
    }
    return suggestions;
  } catch (error) {
    console.error('getSuggestedQuestions Error:', error);
    return [];
  }
}

/**
 * ฟังก์ชันหลักสำหรับรับคำถามจาก Frontend ประมวลผล ค้นหา และเรียก Gemini API
 * @param {string} userMessage - คำถามจากผู้ใช้
 * @param {string} sessionId - รหัสเซสชันของผู้ใช้
 * @return {Object} ผลลัพธ์สำหรับส่งกลับ Frontend
 */
function processUserQuery(userMessage, sessionId) {
  const safeSessionId = String(sessionId || 'anonymous').slice(0, 64);

  try {
    // 1. ตรวจสอบความถูกต้องของคำถาม (Input Validation)
    if (!userMessage || typeof userMessage !== 'string') {
      return createResponse_(false, 'กรุณาพิมพ์คำถามก่อนส่งข้อความ', [], 'INVALID_INPUT');
    }

    const cleanQuery = userMessage.trim();
    if (cleanQuery.length === 0) {
      return createResponse_(false, 'กรุณาพิมพ์คำถามก่อนส่งข้อความ', [], 'INVALID_INPUT');
    }

    if (cleanQuery.length > CONFIG.MAX_QUERY_LENGTH) {
      return createResponse_(
        false,
        `คำถามยาวเกินกำหนด (สูงสุด ${CONFIG.MAX_QUERY_LENGTH} ตัวอักษร) กรุณาย่อคำถามให้กระชับขึ้น`,
        [],
        'INVALID_INPUT'
      );
    }

    // 2. อ่านข้อมูลจากชีต Knowledge
    const knowledgeDocs = readKnowledgeBase_();
    if (knowledgeDocs.length === 0) {
      const emptyMsg = 'ขออภัย ขณะนี้ยังไม่มีข้อมูลในฐานความรู้ของระบบ กรุณาติดต่อผู้ดูแลระบบ';
      logChatHistory_(safeSessionId, cleanQuery, emptyMsg, '-', 'EMPTY_DB');
      return createResponse_(true, emptyMsg, [], 'EMPTY_DB');
    }

    // 3. ค้นหาข้อมูลที่เกี่ยวข้องกับคำถาม
    const matchedDocs = searchRelevantDocs_(cleanQuery, knowledgeDocs);

    // 4. หากไม่พบข้อมูลที่เกี่ยวข้องเลย ให้แจ้งผู้ใช้ทันทีโดยไม่เรียก AI
    if (matchedDocs.length === 0) {
      const notFoundMsg = 'ขออภัย ไม่พบข้อมูลที่เกี่ยวข้องกับคำถามของคุณในฐานความรู้ของระบบ กรุณาลองเปลี่ยนคำค้นหา หรือติดต่อเจ้าหน้าที่ที่เกี่ยวข้องโดยตรง';
      logChatHistory_(safeSessionId, cleanQuery, notFoundMsg, '-', 'NOT_FOUND');
      return createResponse_(true, notFoundMsg, [], 'NOT_FOUND');
    }

    // 5. ส่งข้อมูลที่ค้นพบให้ Gemini API เรียบเรียงคำตอบ
    const aiAnswer = callGeminiWithContext_(cleanQuery, matchedDocs);

    // 6. ตรวจสอบว่า Gemini ตอบว่าไม่พบข้อมูลในบริบทที่ส่งไปหรือไม่
    const isNotFoundByAI = aiAnswer.includes('ไม่พบข้อมูลที่เกี่ยวข้องในฐานความรู้ของระบบ');
    const finalSources = isNotFoundByAI
      ? []
      : matchedDocs.map(doc => ({
          id: doc.id,
          title: doc.title,
          category: doc.category,
          sourceRef: doc.sourceRef
        }));

    const sourceSummaryText = finalSources.length > 0
      ? finalSources.map(s => `${s.id} (${s.sourceRef})`).join(', ')
      : '-';

    const logStatus = isNotFoundByAI ? 'NOT_FOUND' : 'ANSWERED';

    // 7. บันทึกประวัติการสนทนาลงชีต ChatLogs
    logChatHistory_(safeSessionId, cleanQuery, aiAnswer, sourceSummaryText, logStatus);

    return createResponse_(true, aiAnswer, finalSources, logStatus);

  } catch (error) {
    console.error('processUserQuery Error:', error);
    const errorMessage = error.message || 'เกิดข้อผิดพลาดในการประมวลผลระบบ';
    logChatHistory_(safeSessionId, String(userMessage || ''), `ERROR: ${errorMessage}`, '-', 'ERROR');
    return createResponse_(
      false,
      `ขออภัย ระบบเกิดข้อขัดข้องชั่วคราว: ${errorMessage}`,
      [],
      'ERROR'
    );
  }
}

/**
 * อ่านข้อมูลทั้งหมดจากชีต Knowledge เฉพาะแถวที่มีสถานะ Active
 */
function readKnowledgeBase_() {
  const ss = getTargetSpreadsheet_();
  const sheet = ss.getSheetByName(CONFIG.KNOWLEDGE_SHEET);
  if (!sheet) {
    throw new Error(`ไม่พบชีต "${CONFIG.KNOWLEDGE_SHEET}" ใน Google Sheets`);
  }

  const values = sheet.getDataRange().getValues();
  const docs = [];

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const status = String(row[6] || '').trim().toLowerCase();
    const content = String(row[4] || '').trim();

    if (status === 'active' && content.length > 0) {
      docs.push({
        id: String(row[0] || `ROW-${i + 1}`).trim(),
        category: String(row[1] || 'ทั่วไป').trim(),
        title: String(row[2] || 'ไม่มีหัวข้อ').trim(),
        keywords: String(row[3] || '').trim(),
        content: content,
        sourceRef: String(row[5] || 'ฐานข้อมูลภายใน').trim()
      });
    }
  }
  return docs;
}

/**
 * ค้นหาและจัดอันดับความเกี่ยวข้องของเอกสาร (รองรับภาษาไทยแบบไม่มีเว้นวรรค)
 */
function searchRelevantDocs_(query, docs) {
  const normalizedQuery = query.toLowerCase().replace(/\s+/g, ' ').trim();
  const queryNoSpace = normalizedQuery.replace(/\s+/g, '');
  const queryTokens = normalizedQuery
    .split(/[\s,?.!ฯ"'()[\]{}-]+/)
    .filter(token => token.length >= 2);
  const queryTrigrams = generateTrigrams_(queryNoSpace);

  const scoredDocs = docs.map(doc => {
    let score = 0;
    const titleLower = doc.title.toLowerCase();
    const categoryLower = doc.category.toLowerCase();
    const contentLower = doc.content.toLowerCase();
    const keywordsList = doc.keywords
      .split(/[,|;]+/)
      .map(k => k.trim().toLowerCase())
      .filter(k => k.length >= 2);

    // 1. ตรวจสอบ Keywords ตรงกับคำถาม
    for (const kw of keywordsList) {
      if (normalizedQuery.includes(kw)) {
        score += 10;
      } else if (kw.includes(normalizedQuery) && normalizedQuery.length >= 3) {
        score += 7;
      }
    }

    // 2. ตรวจสอบหัวข้อ (Title)
    if (normalizedQuery.includes(titleLower)) {
      score += 10;
    } else if (titleLower.includes(normalizedQuery) && normalizedQuery.length >= 3) {
      score += 7;
    }

    // 3. ตรวจสอบคำย่อย (Tokens)
    for (const token of queryTokens) {
      if (titleLower.includes(token)) score += 3.5;
      if (categoryLower.includes(token)) score += 2.0;
      if (contentLower.includes(token)) score += 1.5;
    }

    // 4. ตรวจสอบความคล้ายระดับกลุ่มอักขระ 3 ตัว (Thai Character Trigrams)
    if (queryTrigrams.size > 0) {
      const docCombinedNoSpace = `${titleLower}${doc.keywords.toLowerCase()}${contentLower}`.replace(/\s+/g, '');
      let matchedTrigrams = 0;
      queryTrigrams.forEach(tri => {
        if (docCombinedNoSpace.includes(tri)) {
          matchedTrigrams++;
        }
      });
      const trigramRatio = matchedTrigrams / queryTrigrams.size;
      score += trigramRatio * 12;
    }

    return { ...doc, score };
  });

  return scoredDocs
    .filter(doc => doc.score >= CONFIG.MIN_SCORE_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, CONFIG.MAX_CONTEXT_DOCS);
}

/**
 * สร้างเซตของกลุ่มอักขระ 3 ตัวติดกัน (Trigrams) สำหรับภาษาไทย
 */
function generateTrigrams_(text) {
  const trigrams = new Set();
  if (!text || text.length < 3) return trigrams;
  for (let i = 0; i <= text.length - 3; i++) {
    trigrams.add(text.substring(i, i + 3));
  }
  return trigrams;
}

/**
 * เรียกใช้ Gemini API โดยส่งเฉพาะข้อมูลที่ค้นพบเป็นบริบท
 */
function callGeminiWithContext_(userQuery, matchedDocs) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('ไม่พบค่า GEMINI_API_KEY ใน Script Properties กรุณาตั้งค่า API Key ก่อนใช้งาน');
  }

  const contextBlock = matchedDocs.map((doc, idx) => {
    return [
      `--- เอกสารอ้างอิงที่ ${idx + 1} ---`,
      `รหัสเอกสาร: ${doc.id}`,
      `หมวดหมู่: ${doc.category}`,
      `หัวข้อ: ${doc.title}`,
      `แหล่งที่มา: ${doc.sourceRef}`,
      `เนื้อหา: ${doc.content}`
    ].join('\n');
  }).join('\n\n');

  const systemInstruction = [
    'คุณคือผู้ช่วยอัจฉริยะ (AI Knowledge Assistant) ที่ทำหน้าที่ตอบคำถามจากฐานความรู้ขององค์กรเท่านั้น',
    'กฎเหล็กที่ต้องปฏิบัติตามอย่างเคร่งครัด:',
    '1. ตอบคำถามโดยอ้างอิงจาก "ข้อมูลอ้างอิงที่ได้รับ" ด้านล่างนี้เท่านั้น',
    '2. ห้ามนำความรู้ภายนอก ห้ามคาดเดา และห้ามแต่งเติมข้อมูลที่ไม่มีระบุอยู่ในข้อมูลอ้างอิงโดยเด็ดขาด',
    '3. หากข้อมูลอ้างอิงที่ได้รับไม่มีคำตอบสำหรับคำถามของผู้ใช้ ให้ตอบกลับด้วยประโยคนี้เท่านั้น: "ขออภัย ไม่พบข้อมูลที่เกี่ยวข้องในฐานความรู้ของระบบ กรุณาลองเปลี่ยนคำค้นหา หรือติดต่อเจ้าหน้าที่ที่เกี่ยวข้องโดยตรง"',
    '4. เรียบเรียงคำตอบเป็นภาษาไทยที่สุภาพ กระชับ ชัดเจน และอ่านง่าย สามารถใช้ข้อย่อย (-) หรือตัวหนา (**ข้อความ**) เพื่อเน้นจุดสำคัญได้',
    '5. ห้ามสร้างโค้ด HTML, แท็ก <script> หรือลิงก์แปลกปลอมในคำตอบ'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.GEMINI_MODEL}:generateContent`;

  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `ข้อมูลอ้างอิงที่ได้รับ:\n\n${contextBlock}\n\n====================\nคำถามของผู้ใช้: ${userQuery}`
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      topP: 0.8,
      maxOutputTokens: 1024
    }
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey.trim()
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch(url, options);
  const statusCode = response.getResponseCode();
  const responseBody = response.getContentText();

  if (statusCode !== 200) {
    console.error(`Gemini API Error (${statusCode}):`, responseBody);
    if (statusCode === 400 || statusCode === 403) {
      throw new Error('API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง Gemini API');
    } else if (statusCode === 429) {
      throw new Error('ระบบมีการใช้งานหนาแน่นเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่');
    }
    throw new Error(`การเชื่อมต่อ AI ขัดข้อง (รหัสข้อผิดพลาด: ${statusCode})`);
  }

  const parsed = JSON.parse(responseBody);
  const candidate = parsed.candidates && parsed.candidates[0];
  const answerText = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0]
    ? candidate.content.parts[0].text
    : null;

  if (!answerText) {
    throw new Error('AI ไม่สามารถสร้างคำตอบได้ในขณะนี้');
  }

  return answerText.trim();
}

/**
 * บันทึกประวัติการสนทนาลงชีต ChatLogs โดยใช้ LockService ป้องกันข้อมูลชนกัน
 */
function logChatHistory_(sessionId, question, answer, sourcesUsed, status) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    const ss = getTargetSpreadsheet_();
    let logSheet = ss.getSheetByName(CONFIG.LOGS_SHEET);

    if (!logSheet) {
      logSheet = ss.insertSheet(CONFIG.LOGS_SHEET);
      logSheet.appendRow(['Timestamp', 'Session_ID', 'User_Question', 'AI_Answer', 'Sources_Used', 'Status']);
    }

    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    logSheet.appendRow([
      timestamp,
      sessionId,
      question,
      answer,
      sourcesUsed,
      status
    ]);
  } catch (e) {
    console.error('logChatHistory_ Error:', e);
  } finally {
    lock.releaseLock();
  }
}

/**
 * สร้างโครงสร้าง Response มาตรฐานสำหรับส่งกลับ Frontend
 */
function createResponse_(success, answer, sources, status) {
  return {
    success: success,
    answer: answer,
    sources: sources || [],
    status: status,
    timestamp: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm')
  };
}