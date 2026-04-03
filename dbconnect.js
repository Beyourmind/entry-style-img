const oracledb = require("oracledb");

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

async function getConnection() {
  return await oracledb.getConnection({
      user: 'BS',
      password: 'BS4589',
      connectString: '192.100.10.100:1521/go'
  });
}

module.exports = { getConnection };