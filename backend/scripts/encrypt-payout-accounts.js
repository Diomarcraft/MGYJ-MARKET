// Cifra los números de cuenta/celular que se guardaron en texto plano
// antes de la migración 07. Seguro de ejecutar varias veces.
//   npm run wallet:encrypt-accounts
require("dotenv").config();
const pool = require("../src/config/database");
const secureField = require("../src/utils/secureField");

(async () => {
  if (!secureField.isAvailable()) {
    console.error("❌ Define PAYOUT_ENCRYPTION_KEY (64 caracteres hex) en backend/.env");
    process.exit(1);
  }
  const [rows] = await pool.query(
    `SELECT poac_id, poac_account_number, poac_phone FROM payout_accounts
     WHERE poac_number_encrypted IS NULL AND (poac_account_number IS NOT NULL OR poac_phone IS NOT NULL)`
  );
  for (const r of rows) {
    const number = String(r.poac_account_number || r.poac_phone).replace(/\D/g, "");
    await pool.query(
      `UPDATE payout_accounts SET poac_number_encrypted = ?, poac_number_last4 = ?, poac_account_number = NULL, poac_phone = NULL
       WHERE poac_id = ?`,
      [secureField.encrypt(number), secureField.last4(number), r.poac_id]
    );
  }
  console.log(`✅ ${rows.length} cuenta(s) cifrada(s).`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });
