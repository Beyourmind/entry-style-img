const util = require('util');
if (!util.isDate) util.isDate = (d) => d instanceof Date;
const express = require('express');
const oracledb = require('oracledb');
const { getConnection } = require("./dbconnect");
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const app = express();
const PORT = 9505;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/style-images', express.static('I:/ORAIMAGE/STYLE'));

app.get('/data', async (req, res) => {
  let connection;
  const PSTYLE = (req.query.PSTYLE || '').trim().toUpperCase();
  const PSEASON = (req.query.PSEASON || '').trim().toUpperCase();

  try {
    connection = await getConnection();

    const sql01 = `
      SELECT A.STYLE,
             A.SEASON,
             A.CUSTOMER,
             SUM(QTYCUST) QTYCUST
      FROM JB_JOB_OCR A, JB_JOB_OCR_H B
      WHERE A.OCRNO = B.OCRNO
        AND B.TYPEOCRNO = 'O'
        AND A.STYLE = :PSTYLE
        AND A.SEASON = :PSEASON
      GROUP BY A.STYLE, A.SEASON, A.CUSTOMER
    `;

    const result01 = await connection.execute(
      sql01,
      { PSTYLE, PSEASON },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const PCUST = result01.rows[0].CUSTOMER;

    const sql02 = `
        SELECT A.CUSTOMER,A.SEASON,A.STYLE,A.ITEMNO,A.TYPE,A.FILEPATH,A.FILENAME   
          FROM BS_STYLE_IMG A
          WHERE A.CUSTOMER = :PCUST 
          AND A.STYLE = :PSTYLE
          AND A.SEASON = :PSEASON
        ORDER BY A.ITEMNO
    `;

    const result02 = await connection.execute(
      sql02,
      { PCUST, PSTYLE, PSEASON },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const sql03 = `
    SELECT A.TXNDATE,A.STATUS,A.REMARK
      FROM BS_STYLE_IMG_H A
      WHERE A.CUSTOMER = :PCUST 
        AND A.STYLE = :PSTYLE
        AND A.SEASON = :PSEASON
      `;

    const result03 = await connection.execute(
      sql03,
      { PCUST, PSTYLE, PSEASON },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const data1 = result01.rows || [];
    const data2 = (result02.rows || []).map(row => ({
      ...row,
      IMAGE_URL: row.FILEPATH
        ? '/style-images/' +
        row.FILEPATH.replace(/^I:\\ORAIMAGE\\STYLE\\?/i, '').replace(/\\/g, '/')
        : null
    }));
    const data3 = result03.rows || [];

    res.json({
      data1,
      data2,
      data3
    });

  } catch (err) {
    console.error('DATA API ERROR =====>');
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (e) { }
    }
  }
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const TYPE = file.fieldname.match(/\[(.+?)\]/)[1];

    const { CUSTOMER, SEASON, STYLE } = req.body;

    const basePath = 'I:/ORAIMAGE/STYLE';

    const folderPath = path.join(
      basePath,
      CUSTOMER,
      SEASON,
      STYLE,
      TYPE
    );

    fs.mkdirSync(folderPath, { recursive: true });
    cb(null, folderPath);
  },

  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  }
});

const upload = multer({ storage });

async function getNextItemNo(connection, STYLE, SEASON, CUSTOMER, TYPE) {
  const result = await connection.execute(
    `SELECT ITEMNO
     FROM BS_STYLE_IMG
     WHERE STYLE = :STYLE
       AND SEASON = :SEASON
       AND CUSTOMER = :CUSTOMER
       AND TYPE = :TYPE
     ORDER BY ITEMNO`,
    { STYLE, SEASON, CUSTOMER, TYPE },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  const used = result.rows.map(r => r.ITEMNO);

  let next = 1;
  for (const no of used) {
    if (no === next) next++;
    else if (no > next) break;
  }
  return next;
}

app.post('/insert', upload.any(), async (req, res) => {
  let connection;

  try {
    const {
      STYLE,
      CUSTOMER,
      SEASON,
      QTYCUST,
      REMARK,
      STATUS
    } = req.body;

    const files = req.files || [];

    const replaceItemNosRaw = req.body.replaceItemNo;
    const replaceItemNos = Array.isArray(replaceItemNosRaw)
      ? replaceItemNosRaw
      : [replaceItemNosRaw];

    connection = await getConnection();

    const bhResult = await connection.execute(
      `UPDATE BS_STYLE_IMG_H
       SET REMARK  = :REMARK,
           STATUS  = :STATUS,
           MODDATE = SYSDATE
       WHERE STYLE = :STYLE
         AND SEASON = :SEASON
         AND CUSTOMER = :CUSTOMER`,
      { STYLE, SEASON, CUSTOMER, REMARK, STATUS }
    );

    if (bhResult.rowsAffected === 0) {
      await connection.execute(
        `INSERT INTO BS_STYLE_IMG_H
         (STYLE, SEASON, CUSTOMER, TXNDATE, QTYCUST, REMARK, STATUS, MODDATE, USERNAME)
         VALUES
         (:STYLE, :SEASON, :CUSTOMER, SYSDATE, :QTYCUST, :REMARK, :STATUS, SYSDATE, USER)`,
        { STYLE, SEASON, CUSTOMER, QTYCUST, REMARK, STATUS }
      );
    }

    const itemNoByType = {};
    let inserted = 0;
    let updated = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];

      const TYPE = file.fieldname.match(/\[(.+?)\]/)[1];

      const rawReplace = replaceItemNos[i];
      const replaceItemNo =
        rawReplace && rawReplace !== 'undefined'
          ? Number(rawReplace)
          : null;

      let ITEMNO;

      if (replaceItemNo !== null && !isNaN(replaceItemNo)) {
        ITEMNO = replaceItemNo;
      } else {
        if (!itemNoByType[TYPE]) {
          itemNoByType[TYPE] = await getNextItemNo(
            connection,
            STYLE,
            SEASON,
            CUSTOMER,
            TYPE
          );
        }

        ITEMNO = itemNoByType[TYPE];
        itemNoByType[TYPE]++;
      }
     
      const idx = String(ITEMNO).padStart(5, '0');
      const newFileName = `${CUSTOMER}-${SEASON}-${STYLE}-${idx}.jpg`;

      const uploadDir = path.dirname(file.path);
      const newPath = path.join(uploadDir, newFileName);

      fs.renameSync(file.path, newPath);

      if (replaceItemNo) {
        await connection.execute(
          `UPDATE BS_STYLE_IMG
           SET FILEPATH = :FILEPATH,
               FILENAME = :FILENAME,
               MODDATE = SYSDATE
           WHERE STYLE = :STYLE
             AND SEASON = :SEASON
             AND CUSTOMER = :CUSTOMER
             AND ITEMNO = :ITEMNO
             AND TYPE = :TYPE`,
          {
            FILEPATH: newPath,
            FILENAME: newFileName,
            STYLE,
            SEASON,
            CUSTOMER,
            ITEMNO,
            TYPE
          }
        );
        updated++;
      } else {
        await connection.execute(
          `INSERT INTO BS_STYLE_IMG
           (STYLE, SEASON, CUSTOMER, ITEMNO, TYPE, FILEPATH, FILENAME, MODDATE, USERNAME)
           VALUES
           (:STYLE, :SEASON, :CUSTOMER, :ITEMNO, :TYPE, :FILEPATH, :FILENAME, SYSDATE, USER)`,
          {
            STYLE,
            SEASON,
            CUSTOMER,
            ITEMNO,
            TYPE,
            FILEPATH: newPath,
            FILENAME: newFileName
          }
        );
        inserted++;
      }
    }

    await connection.commit();
    res.json({ inserted, updated });

  } catch (err) {
    if (connection) await connection.rollback();
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch {}
    }
  }
});

app.post('/delete', async (req, res) => {
  const { ITEMNO, STYLE, CUSTOMER, SEASON, TYPE} = req.body;
  let connection;

  try {
    //console.log('REQ BODY =>', req.body);

    if (!ITEMNO || !STYLE || !CUSTOMER || !SEASON || !TYPE) {
      return res.status(400).json({
        success: false,
        error: 'ข้อมูลไม่ครบ'
      });
    }

    connection = await getConnection();

    const result = await connection.execute(
      `SELECT *
             FROM BS_STYLE_IMG
             WHERE ITEMNO = :ITEMNO
               AND STYLE = :STYLE
               AND CUSTOMER = :CUSTOMER
               AND SEASON = :SEASON
               AND TYPE = :TYPE`,
      { ITEMNO, STYLE, CUSTOMER, SEASON, TYPE },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        error: 'ไม่พบข้อมูลใน DB'
      });
    }

    const { FILEPATH } = result.rows[0];

    const uploadRoot = path.resolve('I:/ORAIMAGE/STYLE');
    const fileName = path.basename(FILEPATH);

    const realPath = path.resolve(
      uploadRoot,
      CUSTOMER,
      SEASON,
      STYLE,
      TYPE,
      fileName
    );

    //console.log('DELETE FILE =>', realPath);

    if (!realPath.startsWith(uploadRoot)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid file path'
      });
    }

    if (!fs.existsSync(realPath)) {
      return res.status(404).json({
        success: false,
        error: 'ไม่พบไฟล์ในโฟลเดอร์'
      });
    }

    fs.unlinkSync(realPath);

    //ลบข้อมูลใน DB
    await connection.execute(
      `DELETE FROM BS_STYLE_IMG
             WHERE ITEMNO = :ITEMNO
               AND STYLE = :STYLE
               AND CUSTOMER = :CUSTOMER
               AND SEASON = :SEASON
               AND TYPE = :TYPE`,
      { ITEMNO, STYLE, CUSTOMER, SEASON, TYPE },
      { autoCommit: true }
    );

    res.json({ success: true });

  } catch (err) {
    res.status(500).json({
      success: false,
      error: err.message
    });
  } finally {
    if (connection) await connection.close();
  }
});

app.post('/delete-all', async (req, res) => {
  const { STYLE, CUSTOMER, SEASON, TYPE } = req.body;
  let connection;

  if (!STYLE || !CUSTOMER || !SEASON || !TYPE) {
    return res.status(400).json({
      success: false,
      error: 'ข้อมูลไม่ครบ'
    });
  }

  try {
    connection = await getConnection();

    const result = await connection.execute(
      `SELECT FILEPATH
       FROM BS_STYLE_IMG
       WHERE STYLE = :STYLE
         AND CUSTOMER = :CUSTOMER
         AND SEASON = :SEASON
         AND TYPE = :TYPE`,
      { STYLE, CUSTOMER, SEASON, TYPE },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const uploadRoot = path.resolve('I:/ORAIMAGE/STYLE');
   for (const row of result.rows) {
      const fileName = path.basename(row.FILEPATH);

      const realPath = path.resolve(
        uploadRoot,
        CUSTOMER,
        SEASON,
        STYLE,
        TYPE,
        fileName
      );

      if (!realPath.startsWith(uploadRoot)) {
        console.warn('SKIP INVALID PATH:', realPath);
        continue;
      }

      if (fs.existsSync(realPath)) {
        fs.unlinkSync(realPath);
      }
    }

    const del = await connection.execute(
      `DELETE FROM BS_STYLE_IMG
       WHERE STYLE = :STYLE
         AND CUSTOMER = :CUSTOMER
         AND SEASON = :SEASON
         AND TYPE = :TYPE`,
      { STYLE, CUSTOMER, SEASON, TYPE },
      { autoCommit: true }
    );

    res.json({
      success: true,
      deleted: del.rowsAffected
    });

  } catch (err) {
    console.error('DELETE ALL ERROR =>', err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  } finally {
    if (connection) await connection.close();
  }
});

app.listen(PORT, () => {
  console.log("Server running on http://localhost:9505");
});