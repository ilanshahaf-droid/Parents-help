@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.ilan.parentshelp

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Size
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File
import kotlin.concurrent.thread

val Accent = Color(0xFFE0563B)
val Calm = Color(0xFF2F6FB5)
val Green = Color(0xFF2E9E6A)
val Bg = Color(0xFFFFF8F1)
val Ink = Color(0xFF2A211C)
val Muted = Color(0xFF7A6E66)
val Card = Color(0xFFFFFFFF)

const val ANYDESK = "com.anydesk.anydeskandroid"

class MainActivity : ComponentActivity() {
    lateinit var prefs: Prefs
    var screen by mutableStateOf("home")

    // help request state
    var recording by mutableStateOf(false)
    var recSeconds by mutableIntStateOf(0)
    var voiceFile by mutableStateOf<File?>(null)
    var shotUri by mutableStateOf<Uri?>(null)
    var shotThumb by mutableStateOf<Bitmap?>(null)
    var includeShot by mutableStateOf(true)
    var sending by mutableStateOf(false)
    var sendError by mutableStateOf(false)
    var note by mutableStateOf("")

    private var recorder: MediaRecorder? = null
    private val ui = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() { if (recording) { recSeconds++; ui.postDelayed(this, 1000) } }
    }

    private val askMic = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) startRecording() else toast("צריך לאשר את המיקרופון כדי להקליט")
    }
    private val askPhotos = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        findShot()
    }
    private val askCall = registerForActivityResult(ActivityResultContracts.RequestPermission()) { callHelper() }
    private val pickPhoto = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) setShot(uri)
    }

    fun g(m: String, f: String) = if (prefs.female) f else m

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        if (!prefs.configured) screen = "settings"
        setContent {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                MaterialTheme(colorScheme = lightColorScheme(primary = Accent, background = Bg)) {
                    Surface(Modifier.fillMaxSize(), color = Bg) { App(this@MainActivity) }
                }
            }
        }
    }

    override fun onDestroy() { stopRecording(); super.onDestroy() }

    fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_LONG).show()

    // ---------- help request ----------

    fun openHelp() {
        voiceFile = null; recSeconds = 0; shotUri = null; shotThumb = null
        includeShot = true; sendError = false; note = ""
        screen = "help"
        val perms = if (Build.VERSION.SDK_INT >= 33)
            arrayOf(Manifest.permission.READ_MEDIA_IMAGES) else arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        if (perms.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) findShot()
        else askPhotos.launch(perms)
    }

    private fun findShot() { Shots.latest(this)?.let { setShot(it) } }

    private fun setShot(uri: Uri) {
        shotUri = uri; includeShot = true
        shotThumb = try { contentResolver.loadThumbnail(uri, Size(480, 960), null) } catch (_: Throwable) { null }
    }

    fun pickImage() = pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))

    fun toggleRecording() {
        if (recording) stopRecording()
        else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startRecording()
        else askMic.launch(Manifest.permission.RECORD_AUDIO)
    }

    private fun startRecording() {
        try {
            val f = File(cacheDir, "voice.m4a").apply { delete() }
            val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else @Suppress("DEPRECATION") MediaRecorder()
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioEncodingBitRate(64000)
            r.setAudioSamplingRate(44100)
            r.setMaxDuration(120_000)
            r.setOutputFile(f.absolutePath)
            r.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) ui.post { stopRecording() }
            }
            r.prepare(); r.start()
            recorder = r; voiceFile = null; recSeconds = 0; recording = true
            ui.postDelayed(ticker, 1000)
        } catch (_: Throwable) { toast("ההקלטה לא הצליחה") }
    }

    private fun stopRecording() {
        val r = recorder ?: return
        recorder = null; recording = false
        try { r.stop(); voiceFile = File(cacheDir, "voice.m4a") } catch (_: Throwable) { voiceFile = null }
        r.release()
    }

    fun sendHelp() {
        if (recording) stopRecording()
        sending = true; sendError = false
        val name = prefs.parentName
        val topic = prefs.topic
        val diag = Diag.report(this)
        val voice = voiceFile
        val shot = if (includeShot) shotUri else null
        val text = note.trim()
        thread {
            val ok = try {
                Ntfy.text(topic, "🆘 $name ${g("צריך", "צריכה")} עזרה",
                    (if (text.isNotEmpty()) "✍️ $text\n\n" else "") +
                    (if (voice != null) "🎤 שלח${g("", "ה")} הקלטה\n" else "") +
                        (if (shot != null) "🖼️ שלח${g("", "ה")} צילום מסך\n" else "") + "\n" + diag,
                    5, "sos")
                if (shot != null) contentResolver.openInputStream(shot)?.use { it.readBytes() }?.let {
                    Ntfy.file(topic, "$name – צילום מסך", "צילום המסך של $name", "screenshot.jpg", it, "image/jpeg")
                }
                if (voice != null && voice.exists()) Ntfy.file(topic, "$name – הקלטה",
                    "הקלטה של $name (${recSeconds} שניות)", "voice.m4a", voice.readBytes(), "audio/mp4")
                true
            } catch (_: Throwable) { false }
            ui.post {
                sending = false
                if (ok) screen = "sent" else sendError = true
            }
        }
    }

    // ---------- remote connection ----------

    fun startRemote() {
        screen = "remote"
        val id = prefs.remoteId
        thread {
            try {
                Ntfy.text(prefs.topic, "🖥️ ${prefs.parentName} מחכה לחיבור מרחוק",
                    (if (id.isNotBlank()) "מזהה AnyDesk: $id\n\n" else "") + Diag.report(this), 5, "computer")
            } catch (_: Throwable) {}
        }
        ui.postDelayed({ if (screen == "remote") openAnyDesk() }, 3500)
    }

    fun openAnyDesk() {
        val i = packageManager.getLaunchIntentForPackage(ANYDESK)
        if (i != null) startActivity(i)
        else try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$ANYDESK")))
        } catch (_: Throwable) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$ANYDESK")))
        }
    }

    // ---------- call / guides ----------

    fun callHelper() {
        val num = Uri.parse("tel:" + prefs.helperPhone.replace(" ", ""))
        val action = if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED)
            Intent.ACTION_CALL else Intent.ACTION_DIAL
        try { startActivity(Intent(action, num)) } catch (_: Throwable) { toast("לא הצלחתי להתקשר") }
    }

    fun callClicked() {
        if (prefs.helperPhone.isBlank()) { toast("לא הוגדר מספר טלפון"); return }
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) callHelper()
        else askCall.launch(Manifest.permission.CALL_PHONE)
    }

    fun openGuides() {
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(prefs.guidesUrl))) } catch (_: Throwable) { toast("לא הצלחתי לפתוח") }
    }

    fun shareTopic() {
        val link = "https://ntfy.sh/" + prefs.topic
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "נושא ההתראות של ${prefs.parentName} באפליקציית ntfy:\n${prefs.topic}\n$link")
        }, "שיתוף"))
    }

    fun sendTest() {
        thread {
            val ok = try {
                Ntfy.text(prefs.topic, "✅ בדיקה מ${prefs.parentName}", "האפליקציה מחוברת.\n\n" + Diag.report(this), 3, "white_check_mark"); true
            } catch (_: Throwable) { false }
            ui.post { toast(if (ok) "נשלחה הודעת בדיקה" else "השליחה נכשלה — לבדוק אינטרנט ונושא") }
        }
    }
}

// =====================================================================
// UI
// =====================================================================

@Composable
fun App(a: MainActivity) {
    BackHandler(enabled = a.screen != "home" && a.prefs.configured) {
        if (a.screen == "help" && a.recording) a.toggleRecording()
        a.screen = "home"
    }
    when (a.screen) {
        "help" -> HelpScreen(a)
        "sent" -> Message(a, "✅", "נשלח ל${a.prefs.helperName}!",
            "${a.prefs.helperName} יקבל את ההודעה ויחזור אלי${a.g("ך", "יך")} בהקדם.")
        "remote" -> RemoteScreen(a)
        "settings" -> SettingsScreen(a)
        else -> Home(a)
    }
}

@Composable
fun BigButton(emoji: String, text: String, sub: String?, color: Color, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 104.dp).clip(RoundedCornerShape(26.dp))
            .background(color).clickable(onClick = onClick).padding(horizontal = 22.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(emoji, fontSize = 40.sp)
        Spacer(Modifier.width(18.dp))
        Column {
            Text(text, color = Color.White, fontSize = 27.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp)
            if (sub != null) Text(sub, color = Color.White.copy(alpha = 0.9f), fontSize = 17.sp)
        }
    }
}

@Composable
fun Home(a: MainActivity) {
    val p = a.prefs
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Spacer(Modifier.height(18.dp))
        // Long press on the greeting opens the settings (for Ilan)
        Text("שלום ${p.parentName} 👋", fontSize = 34.sp, fontWeight = FontWeight.Bold, color = Ink,
            modifier = Modifier.combinedClickable(onClick = {}, onLongClick = { a.screen = "settings" }))
        Text("במה ${p.helperName} יכול לעזור?", fontSize = 21.sp, color = Muted)
        Spacer(Modifier.height(6.dp))
        BigButton("🆘", "צריך עזרה", "לספר ל${p.helperName} מה קרה", Accent) { a.openHelp() }
        BigButton("🖥️", "${p.helperName} יתחבר לטלפון", "והוא יסדר בעצמו", Calm) { a.startRemote() }
        if (p.helperPhone.isNotBlank())
            BigButton("📞", "להתקשר ל${p.helperName}", null, Green) { a.callClicked() }
        if (p.guidesUrl.isNotBlank())
            BigButton("📖", "מדריכים", "הסברים צעד אחרי צעד", Color(0xFF8A5CB8)) { a.openGuides() }
    }
}

@Composable
fun HelpScreen(a: MainActivity) {
    val h = a.prefs.helperName
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("מה קרה?", fontSize = 32.sp, fontWeight = FontWeight.Bold, color = Ink, modifier = Modifier.weight(1f))
            TextButton(onClick = { if (a.recording) a.toggleRecording(); a.screen = "home" }) {
                Text("חזרה", fontSize = 20.sp, color = Muted)
            }
        }

        if (a.sendError) Text("השליחה לא הצליחה. ${a.g("בדוק", "בדקי")} שיש אינטרנט, או ${a.g("התקשר", "התקשרי")} ל$h.",
            color = Accent, fontSize = 18.sp, textAlign = TextAlign.Center)

        Button(
            onClick = { a.sendHelp() }, enabled = !a.sending,
            modifier = Modifier.fillMaxWidth().height(84.dp), shape = RoundedCornerShape(26.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Green)
        ) {
            if (a.sending) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(32.dp))
            else Text("שליחה ל$h", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
        if (a.sendError && a.prefs.helperPhone.isNotBlank())
            OutlinedButton(onClick = { a.callClicked() }, modifier = Modifier.fillMaxWidth().height(64.dp)) {
                Text("📞 להתקשר ל$h", fontSize = 21.sp)
            }
        Text("אפשר לשלוח מיד, או קודם להקליט / לכתוב / לצרף תמונה כאן למטה", fontSize = 16.sp, color = Muted, textAlign = TextAlign.Center)

        // 1. voice message
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Card).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                when {
                    a.recording -> "מקליט… ${a.recSeconds} שניות"
                    a.voiceFile != null -> "✅ ההקלטה מוכנה"
                    else -> "${a.g("ספר", "ספרי")} ל$h מה הבעיה"
                }, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Ink, textAlign = TextAlign.Center
            )
            Box(
                Modifier.size(132.dp).clip(CircleShape)
                    .background(if (a.recording) Accent else Accent.copy(alpha = 0.12f))
                    .clickable { a.toggleRecording() },
                contentAlignment = Alignment.Center
            ) { Text(if (a.recording) "⏹️" else "🎤", fontSize = 56.sp) }
            Text(
                when {
                    a.recording -> "${a.g("לחץ", "לחצי")} כדי לסיים"
                    a.voiceFile != null -> "${a.g("לחץ", "לחצי")} על המיקרופון כדי להקליט מחדש"
                    else -> "${a.g("לחץ", "לחצי")} על המיקרופון ו${a.g("דבר", "דברי")}"
                }, fontSize = 18.sp, color = Muted, textAlign = TextAlign.Center
            )
        }

        // 2. typed message
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Card).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text("✍️ אפשר גם לכתוב", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Ink)
            OutlinedTextField(
                value = a.note, onValueChange = { a.note = it },
                placeholder = { Text("מה קרה? מה צריך? (לא חובה)", fontSize = 19.sp) },
                textStyle = TextStyle(fontSize = 21.sp), minLines = 3,
                modifier = Modifier.fillMaxWidth()
            )
            Text("טיפ: אפשר ללחוץ על המיקרופון שבמקלדת ולהגיד את המילים במקום להקליד", fontSize = 15.sp, color = Muted)
        }

        // 3. screenshot
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Card).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            val thumb = a.shotThumb
            if (a.shotUri != null) {
                if (thumb != null) Image(thumb.asImageBitmap(), null, contentScale = ContentScale.Fit,
                    modifier = Modifier.heightIn(max = 260.dp).clip(RoundedCornerShape(12.dp))
                        .border(1.dp, Color(0x22000000), RoundedCornerShape(12.dp)))
                Row(Modifier.fillMaxWidth().clickable { a.includeShot = !a.includeShot },
                    verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = a.includeShot, onCheckedChange = { a.includeShot = it })
                    Text("לשלוח את התמונה הזו", fontSize = 20.sp, color = Ink)
                }
                TextButton(onClick = { a.pickImage() }) { Text("לבחור תמונה אחרת", fontSize = 17.sp) }
            } else {
                Text("📸 אפשר לצרף צילום מסך", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Ink)
                Text("צילום מסך: ללחוץ יחד על כפתור ההדלקה ועל הנמכת הקול, ואז לחזור לכאן",
                    fontSize = 16.sp, color = Muted, textAlign = TextAlign.Center)
                OutlinedButton(onClick = { a.pickImage() }) { Text("לבחור תמונה", fontSize = 18.sp) }
            }
        }

    }
}

@Composable
fun RemoteScreen(a: MainActivity) {
    val h = a.prefs.helperName
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Spacer(Modifier.height(30.dp))
        Text("🖥️", fontSize = 72.sp)
        Text("$h קיבל הודעה ויתחבר בקרוב", fontSize = 28.sp, fontWeight = FontWeight.Bold,
            color = Ink, textAlign = TextAlign.Center)
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Card).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("מה לעשות:", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Ink)
            Text("1. עוד רגע תיפתח האפליקציה AnyDesk.", fontSize = 20.sp, color = Ink)
            Text("2. כש$h יתחבר יופיע חלון — ${a.g("לחץ", "לחצי")} על \"קבל\" (Accept), אם הוא מופיע.", fontSize = 20.sp, color = Ink)
            Text("3. יופיע חלון שיתוף מסך: למעלה ${a.g("בחר", "בחרי")} \"כל המסך\" (ולא \"אפליקציה אחת\"), ואז ${a.g("לחץ", "לחצי")} \"התחל\".", fontSize = 20.sp, color = Ink, fontWeight = FontWeight.Bold)
            Text("4. ${a.g("השאר", "השאירי")} את הטלפון ו$h יסדר הכול.", fontSize = 20.sp, color = Ink)
        }
        Button(onClick = { a.openAnyDesk() }, modifier = Modifier.fillMaxWidth().height(72.dp),
            shape = RoundedCornerShape(24.dp), colors = ButtonDefaults.buttonColors(containerColor = Calm)) {
            Text("לפתוח עכשיו", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        }
        TextButton(onClick = { a.screen = "home" }) { Text("חזרה", fontSize = 20.sp, color = Muted) }
    }
}

@Composable
fun Message(a: MainActivity, emoji: String, title: String, body: String) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center
    ) {
        Text(emoji, fontSize = 80.sp)
        Spacer(Modifier.height(16.dp))
        Text(title, fontSize = 32.sp, fontWeight = FontWeight.Bold, color = Ink, textAlign = TextAlign.Center)
        Spacer(Modifier.height(10.dp))
        Text(body, fontSize = 22.sp, color = Muted, textAlign = TextAlign.Center)
        Spacer(Modifier.height(36.dp))
        Button(onClick = { a.screen = "home" }, modifier = Modifier.fillMaxWidth().height(72.dp),
            shape = RoundedCornerShape(24.dp)) { Text("חזרה למסך הראשי", fontSize = 23.sp) }
    }
}

@Composable
fun SettingsScreen(a: MainActivity) {
    val p = a.prefs
    var name by remember { mutableStateOf(p.parentName) }
    var female by remember { mutableStateOf(p.female) }
    var helper by remember { mutableStateOf(p.helperName) }
    var phone by remember { mutableStateOf(p.helperPhone) }
    var topic by remember { mutableStateOf(p.topic.ifBlank { Prefs.newTopic() }) }
    var rd by remember { mutableStateOf(p.remoteId) }
    var guides by remember { mutableStateOf(p.guidesUrl) }

    fun save(): Boolean {
        if (name.isBlank() || topic.isBlank()) { a.toast("צריך למלא שם ונושא התראות"); return false }
        p.parentName = name; p.female = female; p.helperName = helper.ifBlank { "אילן" }
        p.helperPhone = phone; p.topic = topic; p.remoteId = rd; p.guidesUrl = guides
        return true
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp).imePadding(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("הגדרות (לאילן)", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = Ink)
        Text("המסך הזה נפתח בלחיצה ארוכה על \"שלום…\" במסך הראשי.", fontSize = 15.sp, color = Muted)

        OutlinedTextField(name, { name = it }, label = { Text("שם ההורה (מופיע בהתראות)") }, modifier = Modifier.fillMaxWidth())
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("פנייה:", fontSize = 17.sp)
            FilterChip(selected = !female, onClick = { female = false }, label = { Text("זכר") })
            FilterChip(selected = female, onClick = { female = true }, label = { Text("נקבה") })
        }
        OutlinedTextField(helper, { helper = it }, label = { Text("שם העוזר") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(phone, { phone = it }, label = { Text("הטלפון שלך (לכפתור החיוג)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())

        HorizontalDivider()
        Text("התראות אליך דרך אפליקציית ntfy", fontSize = 19.sp, fontWeight = FontWeight.Bold)
        Text("להתקין אצלך את ntfy מחנות Play ולהירשם לנושא הזה. כדאי לשים את אותו נושא בשני הטלפונים.",
            fontSize = 15.sp, color = Muted)
        OutlinedTextField(topic, { topic = it.trim().replace(" ", "-") }, label = { Text("נושא (topic)") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { if (save()) a.shareTopic() }) { Text("שיתוף הנושא") }
            OutlinedButton(onClick = { if (save()) a.sendTest() }) { Text("הודעת בדיקה") }
            TextButton(onClick = { topic = Prefs.newTopic() }) { Text("נושא חדש") }
        }

        HorizontalDivider()
        OutlinedTextField(rd, { rd = it }, label = { Text("מזהה AnyDesk של הטלפון הזה (לא חובה)") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(guides, { guides = it }, label = { Text("קישור לאתר המדריכים") },
            singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth())
        OutlinedButton(onClick = { a.openAnyDesk() }) { Text("פתיחת / התקנת AnyDesk") }

        Button(onClick = { if (save()) a.screen = "home" }, modifier = Modifier.fillMaxWidth().height(60.dp)) {
            Text("שמירה", fontSize = 21.sp)
        }
        Spacer(Modifier.height(30.dp))
    }
}
