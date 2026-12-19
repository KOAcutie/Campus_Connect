package edu.campus.connect

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import org.json.JSONObject

@Composable private fun Group(title:String,content:@Composable ColumnScope.()->Unit){
    val c=MaterialTheme.colorScheme
    Column(verticalArrangement=Arrangement.spacedBy(7.dp)){
        Text(title,color=c.primary,fontSize=14.sp,fontWeight=FontWeight.Bold)
        val shape=RoundedCornerShape(20.dp)
        Column(Modifier.fillMaxWidth().clip(shape).background(c.surface).border(1.dp,c.outlineVariant,shape)
            .padding(horizontal=16.dp,vertical=5.dp),content=content)
    }
}
@Composable private fun Entry(title:String,detail:String="",action:(()->Unit)?=null,end:@Composable ()->Unit={}){
    Row(Modifier.fillMaxWidth().then(if(action==null)Modifier else Modifier.clickable(onClick=action))
        .heightIn(min=54.dp).padding(vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
        Column(Modifier.weight(1f).padding(end=8.dp)){
            Text(title,fontWeight=FontWeight.Medium,fontSize=15.sp)
            if(detail.isNotBlank())Caption(detail)
        }
        if(action!=null)Icon(Icons.Default.KeyboardArrowRight,null) else end()
    }
}
@Composable private fun Rule(){HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)}

@Composable fun Profile(d:Desk,v:Voice,user:JSONObject,campus:CampusApplication,night:Boolean,theme:(Boolean)->Unit,
    alerts:Boolean,notifications:Boolean,requestAlerts:()->Unit,settings:()->Unit,task:(suspend ()->Unit)->Unit){
    val id=user.getInt("id")
    val c=MaterialTheme.colorScheme
    val context=LocalContext.current
    val version=remember{context.packageManager.getPackageInfo(context.packageName,0).versionName.orEmpty()}
    var page by remember(id){mutableStateOf("")}
    var success by remember(id){mutableStateOf("")}
    var signingOut by remember{mutableStateOf(false)}
    val name=user.getString("name")
    val email=user.getString("email")
    val ext=user.getString("extension")
    fun leave(){if(!d.busy){page="";d.error=""}}
    BackHandler(page.isNotEmpty()){leave()}
    if(page.isNotEmpty()){
        val password=page=="Change password"
        var newName by remember{mutableStateOf(name)}
        var newEmail by remember{mutableStateOf(email)}
        var current by remember{mutableStateOf("")}
        var replacement by remember{mutableStateOf("")}
        var confirm by remember{mutableStateOf("")}
        Row(verticalAlignment=Alignment.CenterVertically){
            IconButton({leave()},enabled=!d.busy){Icon(Icons.Default.ArrowBack,"Back to profile")}
            Heading(page)
        }
        if(!password){
            Field("Full name",newName){if(it.length<=80)newName=it}
            Field("Sign-in email",newEmail){if(it.length<=254)newEmail=it}
            Caption("Your role and extension $ext stay the same.")
        }
        Field("Current password",current,true){if(it.length<=128)current=it}
        if(password){
            Field("New password",replacement,true){if(it.length<=128)replacement=it}
            Field("Confirm new password",confirm,true){if(it.length<=128)confirm=it}
            Caption(when{
                replacement.isNotEmpty()&&replacement==current->"Choose a different password."
                confirm.isNotEmpty()&&confirm!=replacement->"Passwords do not match."
                else->"Use 12 to 128 characters. Other app sessions will be signed out. Your SIP password stays the same."
            })
        }
        val valid=if(password)replacement.length>=12 && replacement!=current && confirm==replacement
            else newName.isNotBlank() && android.util.Patterns.EMAIL_ADDRESS.matcher(newEmail.trim()).matches() &&
                (name!=newName.trim()||email!=newEmail.trim())
        Action("Save changes",!d.busy&&current.length>=12&&valid){
            val secret=current
            val next=if(password)replacement else null
            task{
                d.editAccount(newName,newEmail,secret,next)
                success=if(password)"Password changed" else "Profile updated"
                page=""
            }
        }
        TextButton({leave()},enabled=!d.busy){Text("Cancel")}
        return
    }
    Heading("Profile")
    Row(Modifier.fillMaxWidth().background(c.surfaceVariant,RoundedCornerShape(22.dp)).padding(16.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(14.dp)){
        Avatar(name,id,56)
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){
            Text(name,fontWeight=FontWeight.Bold,fontSize=20.sp)
            Caption(email)
            Text(user.getString("role").replaceFirstChar{it.uppercase()}+"  ·  Ext. $ext",color=c.primary,fontSize=14.sp,fontWeight=FontWeight.SemiBold)
        }
    }
    if(success.isNotEmpty())Text(success,color=c.primary)
    Group("Account"){
        Entry("Edit profile","Name and sign-in email",{success="";page="Edit profile";d.error=""})
        Rule()
        Entry("Change password",action={success="";page="Change password";d.error=""})
    }
    if(!BuildConfig.ONLINE_DESK)Group("Voice"){
        Entry("SIP extension $ext",v.status){
            TextButton({task{if(v.ready)d.disconnectVoice() else d.connectVoice()}},enabled=!d.busy&&!v.active){
                Text(if(v.ready)"Disconnect" else "Reconnect")
            }
        }
        Rule()
        if(user.getString("role")=="agent"){
            Entry("Available for support"){Switch(d.available,{value->task{d.setAvailability(value)}},enabled=!d.busy)}
            Rule()
        }
        if(!alerts)Entry("Enable alerts","Allow incoming call notifications",requestAlerts)
        else Entry("Background calls",if(campus.listening)"Standby is on. Keep USB connected." else if(v.ready)"Receive calls while locked" else "Connect voice to enable standby"){
            Switch(campus.listening,{if(it)campus.startListening() else campus.stopListening()},enabled=campus.listening||v.ready)
        }
    }
    Group("Notifications"){
        if(!BuildConfig.ONLINE_DESK)Entry("Call alerts",if(alerts)"Incoming calls enabled" else "Incoming calls blocked",settings)
        for(type in listOf("messages","tickets")){
            Rule()
            var on by remember(id,type){mutableStateOf(v.alerts.subscribed(id,type))}
            Entry(if(type=="messages")"New messages" else "Ticket updates"){
                Switch(on,{value->
                    if(value&&!notifications)requestAlerts()
                    else{v.alerts.subscribe(id,type,value);on=value}
                })
            }
        }
        Caption(if(BuildConfig.ONLINE_DESK)"Checks for updates while this app is open." else "Checks for updates while the app is open or in call standby. Manage sounds and permissions in Android settings.")
        TextButton(settings){Text("Android notification settings")}
    }
    Group("Appearance"){
        Entry("Dark mode"){Switch(night,theme)}
    }
    Group("About"){
        Entry("CampusConnect",if(BuildConfig.ONLINE_DESK)"Online help desk" else "IT help desk  ·  Local USB network"){Caption("v$version")}
    }
    OutlinedButton({signingOut=true},Modifier.fillMaxWidth().heightIn(min=50.dp),enabled=!d.busy){
        Text("Sign out",color=c.error,fontWeight=FontWeight.Bold)
    }
    if(signingOut)AlertDialog(onDismissRequest={signingOut=false},title={Text("Sign out?")},
        text={Text(if(BuildConfig.ONLINE_DESK)"This app will stop receiving updates." else "This phone will disconnect from voice and stop receiving updates.")},
        confirmButton={TextButton({signingOut=false;task{d.logout()}}){Text("Sign out",color=c.error)}},
        dismissButton={TextButton({signingOut=false}){Text("Cancel")}})
}
