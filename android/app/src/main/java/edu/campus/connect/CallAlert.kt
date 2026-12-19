package edu.campus.connect

import android.app.*
import android.content.Context
import android.content.Intent
import java.util.UUID

/** Alerts for calls arriving while this process still holds a SIP registration. */
class CallAlert(private val app:Context) {
    private val manager=app.getSystemService(NotificationManager::class.java)
    private val channel="incoming-calls"
    private val notificationId=100
    private var ticket:String?=null
    private val prefs=app.getSharedPreferences("desk-alerts",0)
    private val types=mapOf("messages" to 103,"tickets" to 104)
    fun subscribed(id:Int,type:String)=prefs.getBoolean("$id-$type",false)
    fun watching(id:Int)=types.keys.any{subscribed(id,it)} && manager.areNotificationsEnabled()
    fun subscribe(id:Int,type:String,value:Boolean){
        prefs.edit().putBoolean("$id-$type",value).remove("$id-$type-last").apply()
        if(!value)manager.cancel(types.getValue(type))
    }
    fun clearUpdates(){types.values.forEach{manager.cancel(it)}}
    fun update(id:Int,snapshot:org.json.JSONObject){
        for((type,code) in types){
            if(!subscribed(id,type))continue
            val key="$id-$type-last"
            val latest=snapshot.getLong(type)
            val before=prefs.getLong(key,-1)
            if(before==latest)continue
            prefs.edit().putLong(key,latest).apply()
            if(before<0||latest<=before)continue
            val intent=Intent(app,MainActivity::class.java).setAction("edu.campus.connect."+type)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            val notice=Notification.Builder(app,type)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentTitle(if(type=="messages")"New message" else "Support ticket updated")
                .setContentText("Open CampusConnect to view $type.")
                .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(app,code,intent,PendingIntent.FLAG_IMMUTABLE))
                .build()
            manager.notify(code,notice)
        }
    }

    init {
        for(type in types.keys)manager.createNotificationChannel(NotificationChannel(type,
            type.replaceFirstChar{it.uppercase()},NotificationManager.IMPORTANCE_DEFAULT))
        manager.createNotificationChannel(NotificationChannel(channel,"Incoming calls",
            NotificationManager.IMPORTANCE_HIGH).apply {
            description="Incoming CampusConnect voice calls"
            lockscreenVisibility=Notification.VISIBILITY_PRIVATE
        })
        clear()
        manager.createNotificationChannel(NotificationChannel("missed-calls","Missed calls",
            NotificationManager.IMPORTANCE_DEFAULT))
    }

    private fun action(code:Int):PendingIntent {
        val intent=Intent(app,MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("call",ticket).putExtra("choice",code)
        return PendingIntent.getActivity(app,code,intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)
    }

    fun enabled()=manager.areNotificationsEnabled() && manager.getNotificationChannel(channel)?.importance!=NotificationManager.IMPORTANCE_NONE
    fun show(extension:String){
        if(!enabled()||ticket!=null)return
        ticket=UUID.randomUUID().toString()
        val builder=Notification.Builder(app,channel)
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setCategory(Notification.CATEGORY_CALL)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentTitle("Incoming CampusConnect call")
            .setContentText(if(extension.all{it.isDigit()})"Extension $extension" else "Unknown caller")
            .setContentIntent(action(0))
            .setTimeoutAfter(90000)
            .setOngoing(true)
        // The separate standby notification owns the foreground service slot.
        // Android can reject CallStyle on this independent incoming alert.
        builder.addAction(Notification.Action.Builder(null,"Decline",action(1)).build())
        builder.addAction(Notification.Action.Builder(null,"Answer",action(2)).build())
        try { manager.notify(notificationId,builder.build()) }
        catch(e:RuntimeException){
            ticket=null
            android.util.Log.w("CallAlert","Incoming notification rejected: "+e.javaClass.simpleName)
        }
    }
    fun missed(peer:String){
        if(!manager.areNotificationsEnabled())return
        try{
            val intent=Intent(app,MainActivity::class.java)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .setAction("edu.campus.connect.HISTORY")
            val notice=Notification.Builder(app,"missed-calls")
                .setSmallIcon(android.R.drawable.sym_call_missed)
                .setContentTitle("Missed call")
                .setContentText(if(peer.matches(Regex("[0-9]{4}")))"Extension $peer" else "Unknown caller")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(app,102,intent,PendingIntent.FLAG_IMMUTABLE))
                .build()
            manager.notify(102,notice)
        }catch(e:RuntimeException){android.util.Log.w("CallAlert","Missed alert rejected: "+e.javaClass.simpleName)}
    }
    fun clearMissed(){manager.cancel(102)}
    fun choice(intent:Intent):Int {
        if(ticket==null || intent.getStringExtra("call")!=ticket)return 0
        return intent.getIntExtra("choice",0)
    }
    fun clear(){
        ticket=null
        manager.cancel(notificationId)
    }
}
