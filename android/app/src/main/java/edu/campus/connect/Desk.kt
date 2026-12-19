package edu.campus.connect

import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.*
import java.net.HttpURLConnection
import java.net.URL

fun data(vararg fields: Pair<String,Any>) = JSONObject().apply { fields.forEach { put(it.first,it.second) } }

class Desk(private val sessions:SessionStore,private val voice:Voice) {
    private val base=if(BuildConfig.ONLINE_DESK)
        "https://campusconnect-three-neon.vercel.app/api/" else "http://127.0.0.1:3000/api/"
    private class Expired:Exception()
    private var token = ""
    var user by mutableStateOf<JSONObject?>(null)
        private set
    var contacts by mutableStateOf(emptyList<JSONObject>())
    var calls by mutableStateOf(emptyList<JSONObject>())
    var tickets by mutableStateOf(emptyList<JSONObject>())
    var messages by mutableStateOf(emptyList<JSONObject>())
    var loadingThread by mutableStateOf(false)
    private var conversation:Int?=null
    fun openThread(peer:Int){
        conversation=peer
        messages=emptyList()
        loadingThread=true
        liveError=false
    }
    var inbox by mutableStateOf(emptyMap<Int,JSONObject>())
    var liveError by mutableStateOf(false)
    var available by mutableStateOf(false)
    var queue by mutableStateOf<JSONObject?>(null)
    suspend fun watchQueue(){
        if(BuildConfig.ONLINE_DESK)return
        val session=token
        if(session.isEmpty())return
        while(currentCoroutineContext().isActive && session==token){
            try {
                val snapshot=JSONObject(request("queue"))
                if(session==token)queue=snapshot.takeUnless{it.optBoolean("offline")}
            }catch(e:CancellationException){throw e}
            catch(e:Expired){if(session==token)clearSession();return}
            catch(e:Exception){queue=null}
            delay(5000)
        }
    }
    fun readyAgents():List<String>{
        val agents=queue?.optJSONArray("agents")?:return emptyList()
        return (0 until agents.length()).map{agents.getJSONObject(it)}
            .filter{it.getString("status")=="ready"}.map{it.getString("extension")}
    }
    var error by mutableStateOf("")
    suspend fun editAccount(name:String,email:String,current:String,replacement:String?){
        val session=token
        val result=if(replacement==null)
            request("me",data("name" to name.trim(),"email" to email.trim(),"currentPassword" to current),"PATCH")
        else request("me/password",data("currentPassword" to current,"newPassword" to replacement),"PATCH")
        if(session==token)user=JSONObject(result)
    }
    suspend fun pollUpdates(){
        val session=token
        val id=user?.getInt("id")?:return
        if(!voice.alerts.watching(id)||voice.active)return
        try{
            val snapshot=JSONObject(request("updates"))
            if(session==token)voice.alerts.update(id,snapshot)
        }catch(e:CancellationException){throw e}
        catch(e:Expired){if(session==token)clearSession()}
        catch(_:Exception){ /* Retry on the next poll. */ }
    }
    var busy by mutableStateOf(false)
    var recovering by mutableStateOf(false)
        private set
    private var voiceWanted=false
    private var checking=false
    private var revision=""

    private suspend fun request(path:String, payload:JSONObject?=null, method:String=if(payload==null)"GET" else "POST"):String {
        val session = token
        return withContext(Dispatchers.IO) {
            val conn = URL(base+path).openConnection() as HttpURLConnection
            try {
                conn.instanceFollowRedirects = false
                conn.connectTimeout = if(BuildConfig.ONLINE_DESK)15000 else 5000
                conn.readTimeout = 20000
                conn.requestMethod = method
                if(session.isNotEmpty()) conn.setRequestProperty("Authorization","Bearer $session")
                if(payload!=null){
                    conn.doOutput=true
                    conn.setRequestProperty("Content-Type","application/json")
                    conn.outputStream.use { it.write(payload.toString().toByteArray()) }
                }
                if(conn.responseCode !in 200..299) {
                    if(conn.responseCode==401 && path!="login" && path!="register") throw Expired()
                    val text=conn.errorStream?.bufferedReader()?.use{it.readText()}
                    throw IllegalArgumentException(runCatching{JSONObject(text.orEmpty()).getString("error")}.getOrDefault("Request failed"))
                }
                conn.inputStream.bufferedReader().use { it.readText() }
            } finally { conn.disconnect() }
        }
    }

    suspend fun runTask(block:suspend ()->Unit) {
        if(busy)return
        busy=true
        error=""
        try { block() }
        catch(e:CancellationException){throw e}
        catch(e:Expired){clearSession();error="Session expired. Sign in again."}
        catch(e:IllegalArgumentException){error=e.message?:"Check your input"}
        catch(e:Exception){error=if(BuildConfig.ONLINE_DESK)"Cannot reach CampusConnect. Check your internet connection."
            else "Cannot reach CampusConnect. Check the USB API connection."}
        finally {busy=false}
    }

    private suspend fun rows(path:String):List<JSONObject>{
        val items=JSONArray(request(path))
        return List(items.length()){items.getJSONObject(it)}
    }
    suspend fun restore(){
        token=withContext(Dispatchers.IO){sessions.load()}?:return
        user=JSONObject(request("me"))
        setup()
    }
    suspend fun login(email:String,password:String,name:String?=null){
        val body=data("email" to email.trim(),"password" to password)
        if(name!=null)body.put("name",name.trim())
        val result=JSONObject(request(if(name==null)"login" else "register",body))
        token=result.getString("token")
        withContext(Dispatchers.IO){sessions.save(token)}
        user=result.getJSONObject("user")
        setup()
    }
    private suspend fun setup(){
        available=user?.optInt("available")==1
        try { connectVoice() }
        catch(e:CancellationException){throw e}
        catch(e:Expired){throw e}
        catch(e:Exception){error="Voice unavailable. Retry from Profile."}
        refresh()
    }
    suspend fun connectVoice(){
        if(BuildConfig.ONLINE_DESK)return
        voiceWanted=true
        val session=token
        val config=JSONObject(request("voice"))
        if(session!=token || !voiceWanted || voice.active)return
        val extension=config.getString("extension")
        require(extension==user?.getString("extension")){"Voice account mismatch"}
        revision=config.optString("revision","manual")
        voice.connect(extension,config.getString("server"),config.getString("password"))
    }
    suspend fun disconnectVoice(){
        voiceWanted=false
        recovering=false
        voice.disconnect()
    }
    suspend fun history(){
        val session=token
        val list=rows("calls")
        if(token==session)calls=list
    }
    suspend fun refresh(){
        contacts=rows("contacts")
        tickets=rows("tickets")
        if(!BuildConfig.ONLINE_DESK)history()
    }
    suspend fun logout(){
        try {
            disconnectVoice()
            request("logout",JSONObject())
        }
        finally {clearSession()}
    }
    private fun clearSession(){
        voice.alerts.clearUpdates()
        voice.alerts.clearMissed()
        sessions.clear()
        voice.close()
        release()
    }
    suspend fun recover(){
        val session=token
        if(session.isEmpty() || checking || busy || voice.active || !voiceWanted)return
        checking=true
        try {
            val route=JSONObject(request("voice/route"))
            if(session!=token || busy || !voiceWanted || voice.active)return
            val server=route.getString("server")
            if(server.isBlank()){
                if(voice.serverAddress!=null)voice.close(keepStandby=true)
                recovering=true
                return
            }
            if(server!=voice.serverAddress || route.optString("revision")!=revision ||
                (!voice.ready && voice.status!="Registering…")){
                connectVoice()
            }
            recovering=false
            if(error=="Voice unavailable. Retry from Profile.")error=""
        }
        catch(e:CancellationException){throw e}
        catch(e:Expired){if(session==token)clearSession()}
        catch(_:Exception){if(session==token && voiceWanted)recovering=true}
        finally {checking=false}
    }
    fun release(){
        conversation=null
        loadingThread=false
        voiceWanted=false
        recovering=false
        token=""; user=null; inbox=emptyMap(); liveError=false; available=false;queue=null
        contacts=emptyList(); tickets=emptyList(); calls=emptyList(); messages=emptyList()
    }
    suspend fun submit(title:String,description:String){
        request("tickets",data("subject" to title,"description" to description))
        tickets=rows("tickets")
    }
    suspend fun update(id:Int,resolve:Boolean){
        val body=data("id" to id)
        if(resolve)body.put("status","resolved") else body.put("agentId",user!!.getInt("id"))
        request("tickets",body,"PATCH")
        tickets=rows("tickets")
    }
    suspend fun reopen(id:Int){
        request("tickets",data("id" to id,"status" to "open"),"PATCH")
        tickets=rows("tickets")
    }
    suspend fun setAvailability(value:Boolean){
        request("availability",data("available" to value),"PATCH")
        available=value
    }
    suspend fun thread(peer:Int,wait:Boolean=false){
        if(conversation!=peer)openThread(peer)
        val after=messages.lastOrNull()?.getInt("id")?:0
        val batch=rows("messages?peer=$peer&after=$after&wait="+if(wait)"1" else "0")
        if(conversation!=peer)return
        loadingThread=false
        if(batch.isNotEmpty())messages=(messages+batch).distinctBy{it.getInt("id")}.sortedBy{it.getInt("id")}
    }
    suspend fun listen(tab:Int,peer:Int?){
        val session=token
        if(session.isEmpty())return
        if(tab==0)delay(1200)
        while(currentCoroutineContext().isActive && session==token){
            try {
                when {
                    tab==0 -> {
                        if(BuildConfig.ONLINE_DESK) tickets=rows("tickets") else history()
                        val people=rows("contacts")
                        if(session==token)contacts=people
                    }
                    tab==1 && peer!=null -> thread(peer,!loadingThread)
                    tab==1 -> {
                        inbox=rows("inbox").associateBy{it.getInt("peer")}
                        contacts=rows("contacts")
                    }
                    tab==2 -> {
                        val latest=rows("tickets")
                        if(!busy)tickets=latest
                    }
                    tab==3 -> history()
                    else -> return
                }
                liveError=false
            }catch(e:CancellationException){throw e}
            catch(e:Expired){if(session==token)clearSession();return}
            catch(e:Exception){liveError=true;loadingThread=false}
            if(liveError||peer==null)delay(when(tab){0->15000L;3->5000L;else->3000L})
        }
    }
    suspend fun send(peer:Int,text:String){
        val session=token
        val sent=JSONObject(request("messages",data("recipientId" to peer,"body" to text)))
        if(token==session)inbox=inbox+(peer to sent)
    }
}
