package edu.campus.connect

import android.content.Context
import androidx.compose.runtime.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import org.linphone.core.*

/** One active audio call, using a private lab PBX. Credentials are session-only. */
class Voice(private val app:Context) {
    val alerts=CallAlert(app)
    var showHistory by mutableStateOf(false)
    var openUpdates by mutableIntStateOf(0)
    private var engine:Core?=null
    private var call:Call?=null
    private var unanswered=false
    var status by mutableStateOf("Disconnected")
    var ready by mutableStateOf(false)
    var serverAddress:String?=null
        private set
    var peer by mutableStateOf("")
    var phase by mutableStateOf("")
    var incoming by mutableStateOf(false)
    var muted by mutableStateOf(false)
    var speaker by mutableStateOf(false)
    var stats by mutableStateOf("")
    var elapsed by mutableStateOf("00:00")
        private set
    var transferring by mutableStateOf(false)
        private set
    var transferNote by mutableStateOf("")
        private set
    val active get()=peer.isNotBlank()

    private val events=object:CoreListenerStub(){
        override fun onTransferStateChanged(core:Core,current:Call,state:Call.State){
            if(core!==engine || current!==call)return
            when(state){
                Call.State.Error -> {transferring=false;transferNote="Transfer failed. Check the agent and retry."}
                Call.State.Connected,Call.State.StreamsRunning -> transferNote="Transfer accepted"
                Call.State.OutgoingRinging -> transferNote="Agent ringing…"
                else -> Unit
            }
        }
        override fun onAccountRegistrationStateChanged(core:Core,account:Account,state:RegistrationState,message:String){
            if(core!==engine)return
            ready=state==RegistrationState.Ok
            status=when(state){
                RegistrationState.Ok->"Available"
                RegistrationState.Progress->"Registering…"
                RegistrationState.Failed->"Registration failed • Check SIP details"
                else->"Disconnected"
            }
        }

        override fun onCallStateChanged(core:Core,current:Call,state:Call.State,message:String){
            if(state==Call.State.Released)return
            if(call!=null && current!==call){
                if(state==Call.State.IncomingReceived)current.decline(Reason.Busy)
                return
            }
            if(state==Call.State.End || state==Call.State.Error){
                if(unanswered)alerts.missed(peer)
                unanswered=false
                elapsed="00:00"
                alerts.clear()
                transferring=false; transferNote=""
                call=null; peer=""; phase=""; incoming=false; muted=false; speaker=false; stats=""
                core.isMicEnabled=true
                if(state==Call.State.Error)status="Call failed • "+current.reason
                else if(ready)status="Available"
                return
            }
            call=current
            peer=current.remoteAddress.username?:"Caller"
            incoming=state==Call.State.IncomingReceived
            if(incoming)unanswered=true
            if(state==Call.State.Connected || state==Call.State.StreamsRunning)unanswered=false
            if(incoming)alerts.show(peer) else alerts.clear()
            phase=when(state){
                Call.State.IncomingReceived->"Incoming call"
                Call.State.OutgoingRinging->"Ringing"
                Call.State.Connected,Call.State.StreamsRunning->"Connected"
                Call.State.Paused,Call.State.PausedByRemote->"On hold"
                else->"Connecting…"
            }
        }
    }

    fun connect(extension:String,server:String,secret:String){
        val ip=server.substringBefore(':')
        val port=server.substringAfter(':',"5060").toIntOrNull()
        val parts=ip.split('.')
        if(parts.size!=4 || parts.any{it.toIntOrNull() !in 0..255} ||
            !(ip.startsWith("10.")||ip.startsWith("192.168.")||(parts[0]=="172" && parts[1].toInt() in 16..31)) ||
            port !in 1024..65535 || secret.isBlank()){
            status="Enter a private IP, port and SIP password"; return
        }
        if(active)return
        close(keepStandby=true)
        serverAddress=server
        runCatching {
            val factory=Factory.instance()
            val core=factory.createCore(null,null,app)
            engine=core
            core.addListener(events)
            core.isVideoCaptureEnabled=false
            core.isVideoDisplayEnabled=false
            core.maxCalls=1
            core.transports=core.transports.apply { udpPort=-1; tcpPort=0; tlsPort=0 }
            core.audioPayloadTypes.forEach { it.enable(it.mimeType in listOf("PCMU","PCMA","opus","telephone-event")) }
            core.start()
            val identity=requireNotNull(factory.createAddress("sip:$extension@$ip"))
            val proxy=requireNotNull(factory.createAddress("sip:$ip:$port;transport=udp"))
            val params=core.createAccountParams()
            params.identityAddress=identity
            params.serverAddress=proxy
            params.isRegisterEnabled=true
            params.expires=120
            core.addAuthInfo(factory.createAuthInfo(extension,null,secret,null,null,ip))
            val account=core.createAccount(params)
            status="Registering…"
            core.addAccount(account)
            core.defaultAccount=account
        }.onFailure {close(keepStandby=true);status="Unable to start SIP: "+it.javaClass.simpleName}
    }

    fun dial(number:String){
        val core=engine?:return
        val address=core.defaultAccount?.params?.identityAddress?.clone()?:return
        if(!ready||active||!number.matches(Regex("[0-9]{4}")))return
        address.username=number
        val params=core.createCallParams(null)?:return
        params.isVideoEnabled=false
        if(core.inviteAddressWithParams(address,params)==null)status="Call could not start"
    }
    fun answer(){ unanswered=false;call?.accept() }
    fun transfer(extension:String){
        val current=call?:return
        val target=engine?.defaultAccount?.params?.identityAddress?.clone()?:return
        if(transferring || phase!="Connected" || extension==target.username ||
            extension==peer || !extension.matches(Regex("2[0-9]{3}")))return
        target.username=extension
        transferring=true
        transferNote="Transferring to $extension…"
        if(current.transferTo(target)!=0){
            transferring=false
            transferNote="Transfer could not start"
        }
    }
    fun end(){ unanswered=false;if(incoming)call?.decline(Reason.Declined) else call?.terminate() }
    fun mute(){ muted=!muted; engine?.isMicEnabled=!muted }
    fun route(){
        val kind=if(speaker)AudioDevice.Type.Earpiece else AudioDevice.Type.Speaker
        val device=engine?.audioDevices?.firstOrNull{it.type==kind}?:return
        call?.outputAudioDevice=device
        speaker=!speaker
    }
    fun sample(){
        val current=call?:return
        val audio=current.audioStats
        val codec=current.currentParams?.usedAudioPayloadType?.mimeType?:"Audio"
        val seconds=current.duration.coerceAtLeast(0)
        elapsed="%02d:%02d".format(seconds/60,seconds%60)
        val loss=audio?.receiverLossRate?.takeIf{it.isFinite() && it in 0f..100f}
        stats=codec+(loss?.let{"  ·  %.1f%% packet loss".format(it)}?:"")
    }
    suspend fun disconnect(){
        val core=engine?:return
        val account=core.defaultAccount
        try {
            if(account!=null && ready){
                ready=false
                status="Disconnecting…"
                account.params=account.params.clone().apply { isRegisterEnabled=false }
                // Keep digest credentials until Asterisk acknowledges the unregister.
                withTimeoutOrNull(2500) {
                    while(engine===core && account.state!=RegistrationState.Cleared)delay(50)
                }
            }
        } finally { if(engine===core)close() }
    }
    fun close(keepStandby:Boolean=false){
        unanswered=false
        serverAddress=null
        elapsed="00:00"
        if(!keepStandby)(app.applicationContext as? CampusApplication)?.stopListening()
        alerts.clear()
        transferring=false;transferNote=""
        engine?.let {
            it.removeListener(events)
            it.terminateAllCalls()
            it.clearAccounts()
            it.clearAllAuthInfo()
            it.stop()
        }
        engine=null; call=null; peer=""; ready=false; incoming=false; muted=false; speaker=false; stats="";status="Disconnected"
    }
}
