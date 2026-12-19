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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import java.util.Date
import java.text.DateFormat

val ink=Color(0xFF003735)
val lime=Color(0xFFCEFF34)
val cream=Color(0xFFFCF9F2)
val signalLight=lightColorScheme(
    background=cream,onBackground=ink,surface=cream,onSurface=ink,
    primary=Color(0xFF005C56),onPrimary=Color.White,primaryContainer=Color(0xFFC3F1E9),onPrimaryContainer=ink,
    secondary=Color(0xFF12665E),onSecondary=Color.White,secondaryContainer=Color(0xFFE1F9A1),onSecondaryContainer=ink,
    surfaceVariant=Color(0xFFE9EFEA),onSurfaceVariant=Color(0xFF486360),outline=Color(0xFF607A75),
    outlineVariant=Color(0xFFD4DED8),surfaceContainer=cream,surfaceContainerHigh=Color(0xFFF1F5EE))
val signalDark=darkColorScheme(
    background=Color(0xFF092423),onBackground=cream,surface=Color(0xFF123230),onSurface=cream,
    primary=Color(0xFF92E8D9),onPrimary=ink,primaryContainer=Color(0xFF18544D),onPrimaryContainer=cream,
    secondary=lime,onSecondary=ink,secondaryContainer=Color(0xFF364E2F),onSecondaryContainer=lime,
    surfaceVariant=Color(0xFF203F3C),onSurfaceVariant=Color(0xFFBED6CF),outline=Color(0xFF88A8A2),
    outlineVariant=Color(0xFF31524F),surfaceContainer=Color(0xFF123230),surfaceContainerHigh=Color(0xFF203F3C))

@Composable
fun OnlineDesk(d:Desk,messages:()->Unit,tickets:()->Unit){
    val color=MaterialTheme.colorScheme
    val active=d.tickets.filter{it.optString("status")!="resolved"}
    Heading("Online help desk")
    Column(Modifier.fillMaxWidth().background(ink,RoundedCornerShape(24.dp)).padding(22.dp),
        verticalArrangement=Arrangement.spacedBy(10.dp)){
        Text("ACTIVE TICKETS",color=lime,fontSize=12.sp,letterSpacing=1.sp,fontWeight=FontWeight.Bold)
        Text(active.size.toString(),color=cream,fontSize=44.sp,fontWeight=FontWeight.Bold)
        Text(active.firstOrNull()?.optString("subject")?:"No requests waiting for a response.",
            color=cream,maxLines=2,overflow=TextOverflow.Ellipsis)
        Button(tickets,colors=ButtonDefaults.buttonColors(containerColor=lime,contentColor=ink)){
            Text("View tickets")
        }
    }
    OutlinedButton(messages,Modifier.fillMaxWidth().heightIn(min=54.dp)){
        Icon(Icons.Default.Email,null)
        Spacer(Modifier.width(10.dp))
        Text("Open messages")
    }
    Text("Voice calls",fontWeight=FontWeight.Bold,color=color.onSurface)
    Caption("Use the CampusConnect USB app for voice calls. This app shares messages and tickets with the online dashboard.")
}

@Composable
fun VoiceDesk(d:Desk,v:Voice,ext:String,call:(String)->Unit,retry:()->Unit,history:()->Unit){
    val color=MaterialTheme.colorScheme
    var dial by remember { mutableStateOf(false) }
    var number by remember { mutableStateOf("") }
    var directory by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    BackHandler(dial||directory){dial=false;directory=false;query=""}
    if(directory||dial){
        Row(verticalAlignment=Alignment.CenterVertically){
            IconButton({directory=false;dial=false;query=""}){
                Icon(Icons.Default.ArrowBack,if(dial)"Close dial pad" else "Back to desk")
            }
            Heading(if(dial)"Dial extension" else "Directory")
        }
    }else{
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
            Heading("Voice desk")
            if(v.ready&&v.status=="Available"){
                Row(Modifier.background(color.surfaceVariant,CircleShape).padding(horizontal=10.dp,vertical=7.dp),
                    verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    Box(Modifier.size(8.dp).background(Color(0xFF0CBD83),CircleShape))
                    Text("Available",color=color.onSurfaceVariant,fontSize=12.sp,fontWeight=FontWeight.SemiBold)
                }
            }
        }
    }
    if(!v.ready||v.status!="Available"){
        Caption(v.status)
        if(!v.ready&&v.status!="Registering…")Action("Retry voice connection",!d.busy,retry)
    }
    if(directory){
        Search(query,"Find a name or extension"){query=it}
        val people=d.contacts.filter{it.getString("name").contains(query.trim(),true)||it.getString("extension").contains(query.trim())}
            .sortedBy{it.getString("name").lowercase()}
        if(people.isEmpty())Caption(if(query.isBlank())"No contacts yet." else "No matching contacts.")
        people.forEach{person->
            val target=person.getString("extension")
            val name=person.getString("name")
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                Avatar(name,person.getInt("id"),42)
                Column(Modifier.weight(1f).padding(horizontal=12.dp)){
                    Text(name,fontWeight=FontWeight.SemiBold)
                    val role=person.getString("role")
                    Caption("Ext. "+target+"  ·  "+role.replaceFirstChar{it.uppercase()}+
                        if(role=="agent") if(person.optInt("available")==1)"  ·  Available" else "  ·  Away" else "")
                }
                IconButton({call(target)},enabled=v.ready&&ext!=target){Icon(Icons.Default.Call,"Call $target")}
            }
            HorizontalDivider(Modifier.padding(start=54.dp),color=color.outlineVariant)
        }
        return
    }
    if(!dial){
        val ready=d.queue?.optInt("ready")
        val waiting=d.queue?.optInt("waiting")?:0
        Button({call("6000")},Modifier.fillMaxWidth().heightIn(min=100.dp),enabled=v.ready,
            shape=RoundedCornerShape(24.dp),colors=ButtonDefaults.buttonColors(containerColor=lime,contentColor=ink),
            contentPadding=PaddingValues(horizontal=18.dp,vertical=16.dp)){
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text("IT SUPPORT   /   6000",fontSize=11.sp,letterSpacing=1.sp,fontWeight=FontWeight.Bold)
                Text("Call IT Help Desk",fontSize=21.sp,letterSpacing=(-.55).sp,fontWeight=FontWeight.Bold)
                Text(if(ready==null)"Queue status unavailable" else
                    "$ready "+(if(ready==1)"agent" else "agents")+" ready  ·  $waiting waiting",fontSize=13.sp)
            }
            Box(Modifier.size(48.dp).background(if(v.ready)ink else color.surfaceVariant,CircleShape),contentAlignment=Alignment.Center){
                Icon(Icons.Default.Call,null,Modifier.size(24.dp),tint=if(v.ready)lime else color.onSurfaceVariant)
            }
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
            listOf("Dial extension","Directory").forEachIndexed{index,label->
                OutlinedButton({if(index==0)dial=true else directory=true},
                    Modifier.weight(1f).heightIn(min=58.dp),shape=RoundedCornerShape(17.dp),
                    contentPadding=PaddingValues(horizontal=6.dp,vertical=10.dp),
                    border=BorderStroke(1.dp,color.outlineVariant),
                    colors=ButtonDefaults.outlinedButtonColors(containerColor=color.surface,contentColor=color.onBackground)){
                    if(index==0)Canvas(Modifier.size(17.dp)){
                        for(i in 0..2)for(j in 0..2)drawCircle(color.onBackground,1.7.dp.toPx(),
                            androidx.compose.ui.geometry.Offset((1.7+i*6.8).dp.toPx(),(1.7+j*6.8).dp.toPx()))
                    }else Icon(Icons.Default.Person,null,Modifier.size(21.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(label,fontSize=14.sp,fontWeight=FontWeight.SemiBold,letterSpacing=0.sp)
                }
            }
        }
    }
    if(dial){
        Row(verticalAlignment=Alignment.CenterVertically){
            Text(number.ifBlank{"Enter 4 digits"},Modifier.weight(1f),fontSize=26.sp)
            TextButton({number=number.dropLast(1)},enabled=number.isNotEmpty()){Text("Delete")}
        }
        listOf("123","456","789","*0#").forEach{row->
            Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
                row.forEach{key->
                    FilledTonalButton({if(number.length<4)number+=key},Modifier.weight(1f).heightIn(min=52.dp),
                        enabled=key.isDigit(),shape=RoundedCornerShape(16.dp)){
                        Text(key.toString(),fontSize=21.sp)
                    }
                }
            }
        }
        Action("Call",v.ready&&number.length==4&&number!=ext){call(number)}
    }else{
        Column{
            Row(verticalAlignment=Alignment.CenterVertically){
                Text("Recent calls",Modifier.weight(1f),fontSize=21.sp,fontWeight=FontWeight.Bold)
                TextButton(history){Text("View all")}
            }
            val recent=d.calls.filter{it.optString("caller")==ext||it.optString("callee")==ext}
                .sortedByDescending{it.optLong("startedAt")}.take(3)
            if(recent.isEmpty())Caption("Your latest calls will appear here.")
            Column(Modifier.fillMaxWidth().background(color.surface,RoundedCornerShape(20.dp)).border(1.dp,color.outlineVariant,RoundedCornerShape(20.dp)).padding(horizontal=12.dp)){
                recent.forEachIndexed{index,item->
                    if(index>0)HorizontalDivider(Modifier.padding(start=52.dp),color=color.outlineVariant)
                    val outgoing=item.optString("caller")==ext
                    val other=item.optString(if(outgoing)"callee" else "caller")
                    val outcome=item.optString("outcome")
                    val missed=!outgoing && outcome=="missed"
                    val name=when(other){
                        "6000"->"IT Help Desk"
                        "6001"->"Echo test"
                        else->d.contacts.firstOrNull{it.optString("extension")==other}?.optString("name")?.takeIf{it.isNotBlank()}?:"Extension"
                    }
                    val tone=if(missed)color.error else color.primary
                    Row(Modifier.fillMaxWidth().padding(vertical=9.dp),verticalAlignment=Alignment.CenterVertically){
                        Avatar(name,other.toIntOrNull()?:0,42,missed)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)){
                            Text(name,maxLines=1,overflow=TextOverflow.Ellipsis,fontSize=14.sp,fontWeight=FontWeight.Bold)
                            val label=when{missed->"Missed"; outcome=="busy"->"Busy"; outcome=="failed"->"Failed"
                                outcome=="missed"->"No answer";outgoing->"Outgoing";else->"Incoming"}
                            Text((if(outgoing)"↗  " else "↙  ")+label+" · "+other,color=tone,fontSize=13.sp)
                        }
                        val date=Date(item.optLong("startedAt"))
                        Text(if(android.text.format.DateUtils.isToday(date.time))DateFormat.getTimeInstance(DateFormat.SHORT).format(date)
                            else java.text.SimpleDateFormat("MMM d",java.util.Locale.getDefault()).format(date),fontSize=12.sp,color=color.onSurfaceVariant)
                        IconButton({call(other)},enabled=v.ready&&other!=ext&&other.matches(Regex("[0-9]{4}"))){
                            Icon(Icons.Default.Call,"Call $other",Modifier.size(21.dp))
                        }
                    }
                }
            }
        }
    }
}
