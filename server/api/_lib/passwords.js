// A password check that needs no service: refuses the passwords that attackers try first.
// Supabase's own "leaked password" check is a paid feature, so this covers the worst of it here:
// the most used passwords (8+ characters, since shorter ones are refused anyway), a password that
// is just the email address, one repeated character, and plain runs like 12345678 or abcdefgh.

const COMMON = new Set(`
password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword pa55word pa55w0rd
12345678 123456789 1234567890 12345678910 87654321 987654321 0987654321 11111111 00000000 12341234 11223344 12121212 13131313 69696969 123123123 123321123 1q2w3e4r 1q2w3e4r5t 1qaz2wsx 1qaz2wsx3edc zaq12wsx
qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 qwerty123456 qwertyuiop123 asdfghjk asdfghjkl zxcvbnm1 zxcvbnm123 azertyui azerty123 qazwsxedc q1w2e3r4 q1w2e3r4t5
abcd1234 abc12345 abcdefgh abcdefg1 abcd12345 aa123456 a1234567 a12345678 abc123456 test1234 testtest test12345
iloveyou iloveyou1 iloveyou2 iloveyou123 ilovegod1 loveyou1 lovelove love1234 sunshine sunshine1 princess princess1 princesa1 butterfly babygirl1 superman superman1 batman123 spiderman spiderman1
football football1 baseball baseball1 basketball soccer123 hockey123 liverpool chelsea1 arsenal1 manchester barcelona realmadrid juventus juventus1 inter1908 milan1899 forzaroma forzajuve forzaitalia napoli1926 napoli123 fiorentina
letmein1 letmein123 welcome1 welcome123 welcome12 admin123 admin1234 administrator adminadmin root1234 changeme changeme1 default1 master123 trustno1 whatever1 starwars1 monkey123 dragon123 shadow123 michael1 jordan23 charlie1 daniel12 jessica1 ashley12 nicole12
rocketleague rocketleague1 rocket123 aerial123 aerialrl octane123 boostboost gaming123 fortnite1 fortnite123 minecraft minecraft1 playstation roblox123 callofduty
ciaociao ciaociao1 ciao1234 ciao12345 ciaobello password.1 passwordpassword amoremio tiamo123 tvb12345 italia123 italia2020 italia2024 italia1990 roma1234 milano123 firenze1 firenze123 bellissima computer1 computer123
iloveyou! letmein! qwerty!! abcabc123 aaaaaaaa bbbbbbbb zzzzzzzz 123456aa 123456ab 123456abc 1234qwer 1234abcd 12qwaszx 12345qwert qwert12345 asd12345 asdasd123 asdfasdf zxczxc123 passpass pass1234 pass12345
`.split(/\s+/).filter(Boolean));

const RUNS = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba', 'qwertyuiopasdfghjklzxcvbnm'];

/**
 * True when the password is one an attacker would try first.
 * @param password  the candidate
 * @param email     the account's email, when known (a password built from it is refused too)
 */
function isWeak(password, email) {
  const p = String(password || '').toLowerCase();
  if (COMMON.has(p)) return true;
  if (/^(.)\1+$/.test(p)) return true;                            // aaaaaaaa
  if (RUNS.some(run => run.includes(p))) return true;             // 12345678, abcdefgh, qwertyui
  const mail = String(email || '').toLowerCase();
  if (mail) {
    const local = mail.split('@')[0];
    if (p === mail || p === local || (local.length >= 6 && p.includes(local) && p.length <= local.length + 3)) return true;
  }
  return false;
}

module.exports = { isWeak };
