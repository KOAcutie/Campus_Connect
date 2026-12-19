package edu.campus.connect

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.style.*
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONObject

private val hangup=Color(0xFFBD3447)

@Composable private fun Control(label:String,active:Boolean,icon:Int,onClick:()->Unit){
    val c=MaterialTheme.colorScheme
    Column(horizontalAlignment=Alignment.CenterHorizontally){
        FilledIconButton(onClick,Modifier.size(60.dp),
            colors=IconButtonDefaults.filledIconButtonColors(containerColor=if(active)lime else c.surfaceVariant,
                contentColor=if(active)ink else c.onSurface)){
            Icon(painterResource(icon),label,Modifier.size(26.dp))
        }
        Text(label,Modifier.padding(top=6.dp),fontSize=14.sp,fontWeight=FontWeight.SemiBold)
    }
}

@Composable fun CallView(d:Desk,v:Voice,user:JSONObject,visible:Boolean,answer:()->Unit){
    val c=MaterialTheme.colorScheme
    val connected=v.phase=="Connected"
    val name=d.contacts.firstOrNull{it.optString("extension")==v.peer}
        ?.optString("name")?.trim()?.takeIf{it.isNotBlank()}
        ?:when(v.peer){"6000"->"IT Help Desk";"6001"->"Echo test";else->null}
    val display=name?:if(v.peer.all{it.isDigit()})"Extension "+v.peer else "Unknown caller"
    LaunchedEffect(v.peer,v.phase,visible){
        if(visible&&connected)while(isActive){v.sample();delay(1000)}
    }
    Column(Modifier.fillMaxSize().padding(horizontal=22.dp,vertical=14.dp),horizontalAlignment=Alignment.CenterHorizontally){
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Icon(Icons.Default.Call,null,Modifier.size(16.dp),tint=c.primary)
            Text("CampusConnect",color=c.primary,fontWeight=FontWeight.Bold,fontSize=15.sp)
        }
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
            horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(10.dp,Alignment.CenterVertically)){
            Text(v.phase,Modifier.background(if(v.incoming)lime else c.surfaceVariant,CircleShape)
                .padding(horizontal=16.dp,vertical=7.dp),color=if(v.incoming)ink else c.onSurfaceVariant,
                fontSize=14.sp,fontWeight=FontWeight.SemiBold)
            Box(Modifier.size(126.dp).border(1.dp,c.outlineVariant,CircleShape).padding(10.dp)
                .background(c.primaryContainer,CircleShape),contentAlignment=Alignment.Center){
                if(name==null)Icon(Icons.Default.Call,null,Modifier.size(40.dp),tint=c.onPrimaryContainer)
                else Text(if(name.startsWith("IT "))"IT" else name.split(' ').filter{it.isNotEmpty()}.take(2).joinToString(""){it.take(1).uppercase()},
                    fontWeight=FontWeight.Bold,fontSize=34.sp,color=c.onPrimaryContainer)
            }
            Text(display,fontFamily=FontFamily.Serif,fontSize=32.sp,lineHeight=37.sp,fontWeight=FontWeight.Bold,
                textAlign=TextAlign.Center,maxLines=2,overflow=TextOverflow.Ellipsis)
            if(name!=null)Caption("Extension "+v.peer)
            if(connected){
                Text(v.elapsed,fontSize=29.sp,fontFamily=FontFamily.Monospace,color=c.primary)
                if(v.stats.isNotBlank())Caption(v.stats)
                if(v.routeNote.isNotBlank())Caption(v.routeNote)
            }
            if(user.getString("role")!="student" && v.phase=="Connected"){
                var selected by remember(v.peer){mutableStateOf("")}
                val options=d.readyAgents().filter{it!=v.peer&&it!=user.getString("extension")}
                if(v.transferNote.isNotEmpty())Caption(v.transferNote)
                if(!v.transferring){
                    Text("Transfer call",fontWeight=FontWeight.Bold)
                    if(options.isEmpty())Caption("No other queue agent is ready.")
                    options.forEach{ext->
                        val name=d.contacts.firstOrNull{it.optString("extension")==ext}?.optString("name")?:"Agent"
                        TextButton({selected=ext}){Text("$name · $ext")}
                    }
                    if(selected in options)AlertDialog(
                        onDismissRequest={selected=""},
                        title={Text("Transfer to $selected?")},
                        text={Text("You will leave the call and the caller will be routed to this agent.")},
                        confirmButton={TextButton({v.transfer(selected);selected=""}){Text("Transfer")}},
                        dismissButton={TextButton({selected=""}){Text("Cancel")}}
                    )
                }
            }
        }
        if(v.incoming){
            Row(Modifier.fillMaxWidth().padding(bottom=18.dp),horizontalArrangement=Arrangement.SpaceAround){
                for(accept in listOf(false,true)){
                    val label=if(accept)"Answer" else "Decline"
                    Column(horizontalAlignment=Alignment.CenterHorizontally){
                        FilledIconButton({if(accept)answer() else v.end()},Modifier.size(76.dp),
                            colors=IconButtonDefaults.filledIconButtonColors(containerColor=if(accept)lime else hangup,
                                contentColor=if(accept)ink else Color.White)){
                            Icon(Icons.Default.Call,label,Modifier.size(32.dp).rotate(if(accept)0f else 135f))
                        }
                        Text(label,Modifier.padding(top=8.dp),fontWeight=FontWeight.Bold)
                    }
                }
            }
        }else{
            if(connected){
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
                    Control(if(v.muted)"Unmute" else "Mute",v.muted,if(v.muted)R.drawable.muted else R.drawable.microphone){v.mute()}
                    Control(if(v.speaker)"Earpiece" else "Speaker",v.speaker,R.drawable.speaker){v.route()}
                }
                Spacer(Modifier.height(18.dp))
            }
            Button({v.end()},Modifier.fillMaxWidth().heightIn(min=60.dp),colors=ButtonDefaults.buttonColors(containerColor=hangup,contentColor=Color.White)){
                Icon(Icons.Default.Call,null,Modifier.rotate(135f))
                Spacer(Modifier.width(12.dp))
                Text("End call",fontSize=17.sp,fontWeight=FontWeight.Bold)
            }
        }
    }
}
