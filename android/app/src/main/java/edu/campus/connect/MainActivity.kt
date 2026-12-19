package edu.campus.connect

import android.Manifest
import android.content.pm.PackageManager
import android.content.Intent
import android.os.Build
import android.app.NotificationManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONObject

class MainActivity:ComponentActivity(){
    private val campus get()=application as CampusApplication
    private val voice by lazy {campus.voice}
    private lateinit var desk:Desk
    private var answerPending=false
    override fun onNewIntent(intent:Intent){
        super.onNewIntent(intent)
        handleAction(intent)
    }
    private fun handleAction(intent:Intent){
        if(intent.action=="edu.campus.connect.HISTORY")voice.showHistory=true
        if(intent.action=="edu.campus.connect.messages")voice.openUpdates=1
        if(intent.action=="edu.campus.connect.tickets")voice.openUpdates=2
        if(!voice.incoming)return
        when(voice.alerts.choice(intent)){
            1->voice.end()
            2->answerPending=true
        }
    }
    override fun onPostResume(){
        super.onPostResume()
        if(answerPending && voice.incoming && checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)voice.answer()
        answerPending=false
    }
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        campus.screens++
        desk=campus.desk
        handleAction(intent)
        setContent {
            val connected=voice.phase=="Connected"
            DisposableEffect(connected){
                val previous=volumeControlStream
                if(connected)volumeControlStream=android.media.AudioManager.STREAM_VOICE_CALL
                onDispose { if(connected)volumeControlStream=previous }
            }
            Campus(desk,voice)
        }
    }
    override fun onDestroy(){
        super.onDestroy()
        campus.screens--
        if(!isChangingConfigurations)campus.releaseIfIdle()
    }
}

private val palette @Composable get()=MaterialTheme.colorScheme

@Composable
fun Heading(title:String){Text(title,fontSize=if(title=="Voice desk")40.sp else 28.sp,lineHeight=44.sp,
    fontFamily=androidx.compose.ui.text.font.FontFamily.Serif,letterSpacing=(-1).sp,fontWeight=FontWeight.Bold)}
@Composable
fun Caption(text:String){Text(text,fontSize=13.sp,color=palette.onSurfaceVariant)}
@Composable
internal fun Field(label:String,value:String,secret:Boolean=false,change:(String)->Unit){
    OutlinedTextField(value,change,Modifier.fillMaxWidth(),singleLine=true,label={Text(label)},
        shape=RoundedCornerShape(14.dp),
        keyboardOptions=KeyboardOptions(keyboardType=if(secret)KeyboardType.Password else KeyboardType.Text),
        visualTransformation=if(secret)PasswordVisualTransformation() else VisualTransformation.None)
}
@Composable
fun Action(title:String,enabled:Boolean=true,click:()->Unit){
    Button(click,Modifier.fillMaxWidth().heightIn(min=49.dp),enabled=enabled,
        shape=CircleShape,colors=ButtonDefaults.buttonColors(containerColor=lime,contentColor=ink)){
        Text(title,fontWeight=FontWeight.Bold)
    }
}
@Composable
private fun Brand(){
    Row(verticalAlignment=Alignment.CenterVertically){
        Box(Modifier.size(42.dp).background(Color(0xFF004C48),CircleShape),contentAlignment=Alignment.Center){
            Image(androidx.compose.ui.res.painterResource(R.drawable.signal_mark),null,Modifier.fillMaxSize())
        }
        Spacer(Modifier.width(10.dp))
        Text("CampusConnect",fontWeight=FontWeight.Bold,fontSize=19.sp)
    }
}

@Composable
private fun Campus(d:Desk,v:Voice){
    val scope=rememberCoroutineScope()
    val context=LocalContext.current
    val prefs=remember{context.getSharedPreferences("appearance",0)}
    var night by remember { mutableStateOf(prefs.getBoolean("dark",false)) }
    SideEffect{
        val window=(context as ComponentActivity).window
        val controller=androidx.core.view.WindowCompat.getInsetsController(window,window.decorView)
        controller.isAppearanceLightStatusBars=!night
        controller.isAppearanceLightNavigationBars=!night
    }
    val manager=context.getSystemService(NotificationManager::class.java)
    val campus=context.applicationContext as CampusApplication
    var alerts by remember { mutableStateOf(v.alerts.enabled()) }
    var notifications by remember {mutableStateOf(manager.areNotificationsEnabled())}
    var asked by remember { mutableStateOf(false) }
    var visible by remember { mutableStateOf(false) }
    DisposableEffect(context){
        val lifecycle=(context as ComponentActivity).lifecycle
        val observer=androidx.lifecycle.LifecycleEventObserver{_,event->
            if(event==androidx.lifecycle.Lifecycle.Event.ON_RESUME){
                visible=true
                alerts=v.alerts.enabled()
                notifications=manager.areNotificationsEnabled()
                if(!alerts)campus.stopListening()
            }else if(event==androidx.lifecycle.Lifecycle.Event.ON_STOP)visible=false
        }
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){
        asked=true
        notifications=manager.areNotificationsEnabled()
        alerts=v.alerts.enabled()
        if(alerts)campus.startListening()
    }
    fun task(block:suspend ()->Unit){ scope.launch{ d.runTask(block) } }
    LaunchedEffect(d){
        if(d.user==null)d.runTask{d.restore()}
        while(d.user==null && d.error.startsWith("Cannot reach CampusConnect")){
            delay(15000)
            if(d.user==null && !d.busy && d.error.startsWith("Cannot reach CampusConnect"))d.runTask{d.restore()}
        }
    }
    LaunchedEffect(visible,d.user,campus.listening){
        if(visible && d.user!=null && !campus.listening)while(isActive){
            delay(if(v.ready && !d.recovering)60000L else 15000L)
            d.recover()
        }
    }
    var pending by remember {mutableStateOf("")}
    val mic=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){ok->
        if(ok){if(pending=="answer"&&v.incoming)v.answer() else v.dial(pending)}
        else d.error="Microphone access is required for voice calls."
    }
    fun call(number:String){
        if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){
            if(number=="answer")v.answer() else v.dial(number)
        }else {pending=number;mic.launch(Manifest.permission.RECORD_AUDIO)}
    }
    MaterialTheme(colorScheme=if(night)signalDark else signalLight){
        Surface(Modifier.fillMaxSize(),color=palette.background){
            val user=d.user
            val userId=user?.optInt("id")
            var tab by remember(userId){mutableIntStateOf(0)}
            LaunchedEffect(v.showHistory,user){
                if(user!=null && v.showHistory){tab=3;v.showHistory=false}
            }
            var chat by remember(userId){mutableStateOf<JSONObject?>(null)}
            val drafts=remember(userId){mutableStateMapOf<Int,String>()}
            LaunchedEffect(v.openUpdates,userId){
                if(userId!=null&&v.openUpdates in 1..2){
                    chat=null;tab=v.openUpdates;v.openUpdates=0
                }
            }
            LaunchedEffect(visible,userId,campus.listening){
                if(userId!=null&&visible&&!campus.listening)while(isActive){
                    d.pollUpdates()
                    delay(15000)
                }
            }
            val inChat=user!=null && tab==1 && chat!=null && !v.active
            LaunchedEffect(user,tab,v.active,visible){
                if(!BuildConfig.ONLINE_DESK&&visible&&user!=null&&(tab==0||v.active))d.watchQueue()
            }
            LaunchedEffect(user,tab,chat,v.active,visible){
                if(visible&&user!=null&&!v.active) d.listen(tab,chat?.getInt("id"))
            }
            val tabs=listOf("Desk","Messages","Tickets","History","Profile")
            val icons=listOf(Icons.Default.Home,Icons.Default.Email,Icons.Default.List,Icons.Default.DateRange,Icons.Default.Person)
            Column(Modifier.safeDrawingPadding().imePadding()){
                if(user!=null&&!v.active&&!inChat)Row(Modifier.fillMaxWidth().padding(horizontal=18.dp,vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
                    Brand()
                    Spacer(Modifier.weight(1f))
                    if(tab==0){
                        Text(if(BuildConfig.ONLINE_DESK)"Online" else "Ext. "+user.getString("extension"),Modifier.background(palette.surfaceVariant,CircleShape)
                            .padding(horizontal=12.dp,vertical=7.dp),fontSize=13.sp,fontWeight=FontWeight.SemiBold,color=palette.onSurfaceVariant)
                    }
                }
                if(d.busy && user!=null && !v.active)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(user!=null && d.error.isNotEmpty())Text(d.error,Modifier.padding(16.dp),color=palette.error,maxLines=2)
                if(d.liveError&&tab in 0..3&&!v.active)Caption("Updates paused. Retrying…")
                if(d.recovering)Text("Checking the voice server again soon. Keep USB connected.",Modifier.padding(horizontal=18.dp),color=palette.primary)
                val scroll = rememberScrollState()
                LaunchedEffect(tab, chat, v.active, user) { scroll.scrollTo(0) }
                if(user==null)Access(d,::task)
                else if(v.active)CallView(d,v,user,visible){call("answer")}
                else if(tab in 1..3){
                    Box(Modifier.weight(1f).fillMaxWidth()){
                        when(tab){
                            1->{
                                val peer=chat
                                if(peer==null)Inbox(d,user,drafts){person->
                                    d.openThread(person.getInt("id"))
                                    chat=person
                                }else Chat(d,user,peer,drafts,v,{chat=null},::call,::task)
                            }
                            2->Tickets(d,user,::task)
                            3->History(d,user,v,::call)
                        }
                    }
                }else Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll)
                    .padding(horizontal=18.dp,vertical=6.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    when {
                        tab==0 && BuildConfig.ONLINE_DESK->OnlineDesk(d,{tab=1},{tab=2})
                        tab==0->VoiceDesk(d,v,user.getString("extension"),::call,{task{d.connectVoice()}},{tab=3})
                        else->{
                            val settings={
                                context.startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,context.packageName))
                            }
                            Profile(d,v,user,campus,night,{night=it;prefs.edit().putBoolean("dark",it).apply()},
                                alerts,notifications,{
                                    if(Build.VERSION.SDK_INT>=33&&!asked&&!manager.areNotificationsEnabled())permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    else settings()
                                },settings,::task)
                        }
                    }
                }
                if(user!=null&&!v.active&&!inChat)NavigationBar(containerColor=palette.surface){
                    tabs.forEachIndexed{i,t->if(!BuildConfig.ONLINE_DESK||i!=3)NavigationBarItem(tab==i,{tab=i;chat=null;d.error=""},
                        icon={Icon(icons[i],t)},label={Text(t,fontSize=10.sp,maxLines=1)})}
                }
            }
        }
    }
}
