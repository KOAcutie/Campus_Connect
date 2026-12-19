package edu.campus.connect

import android.app.*
import android.content.Intent
import android.os.IBinder
import androidx.compose.runtime.*
import kotlinx.coroutines.*

class CampusApplication:Application(){
    val voice by lazy { Voice(this) }
    val desk by lazy { Desk(SessionStore(this),voice) }
    var listening by mutableStateOf(false)
    var screens=0

    fun startListening(){
        if(listening || !voice.ready || !voice.alerts.enabled())return
        listening=true
        try { startForegroundService(Intent(this,VoiceService::class.java)) }
        catch(_:RuntimeException){listening=false;desk.error="Open Profile and retry background calls."}
    }

    fun stopListening(){
        if(!listening)return
        listening=false
        stopService(Intent(this,VoiceService::class.java))
    }

    fun releaseIfIdle(){
        if(screens==0 && !listening){
            voice.close()
            desk.release()
        }
    }
}

class VoiceService:Service(){
    private val campus get()=application as CampusApplication
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    override fun onBind(intent:Intent?):IBinder?=null

    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        if(intent?.action=="stop" || !campus.listening){
            campus.stopListening()
            stopSelf()
            return START_NOT_STICKY
        }
        val channel="voice-standby"
        val manager=getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(channel,"Background calls",NotificationManager.IMPORTANCE_LOW))
        val open=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
        val stop=PendingIntent.getService(this,0,Intent(this,VoiceService::class.java).setAction("stop"),PendingIntent.FLAG_IMMUTABLE)
        val notice=Notification.Builder(this,channel)
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle("CampusConnect · Background calls")
            .setContentText("Keeping the local voice connection open")
            .setContentIntent(open).setOngoing(true)
            .addAction(Notification.Action.Builder(null,"Stop background mode",stop).build()).build()
        try { startForeground(101,notice) }
        catch(_:RuntimeException){
            campus.desk.error="Background calls unavailable. Check notification settings."
            stopSelf()
            return START_NOT_STICKY
        }
        scope.launch {
            while(isActive && campus.listening){
                campus.desk.pollUpdates()
                delay(15000)
            }
        }
        scope.launch {
            while(isActive && campus.listening){
                delay(if(campus.voice.ready && !campus.desk.recovering)60000L else 15000L)
                if(!campus.voice.alerts.enabled()){
                    campus.stopListening()
                    break
                }
                campus.desk.recover()
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent:Intent?){campus.stopListening()}
    override fun onDestroy(){
        scope.cancel()
        campus.listening=false
        campus.releaseIfIdle()
        super.onDestroy()
    }
}
