package edu.campus.connect

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import org.json.JSONObject
import kotlinx.coroutines.launch
import java.time.*
import java.time.format.DateTimeFormatter

private val colors @Composable get()=MaterialTheme.colorScheme
private fun Long.local()=Instant.ofEpochMilli(this).atZone(ZoneId.systemDefault())
private fun Long.clock()=local().format(DateTimeFormatter.ofPattern("h:mm a"))
private fun Long.day():String {
    val date=local().toLocalDate()
    val today=LocalDate.now()
    return when(date){
        today->"Today"
        today.minusDays(1)->"Yesterday"
        else->date.format(DateTimeFormatter.ofPattern(if(date.year==today.year)"EEE, MMM d" else "MMM d, yyyy"))
    }
}
private fun Long.shortTime()=when(day()){
    "Today"->clock()
    "Yesterday"->"Yesterday"
    else->local().format(DateTimeFormatter.ofPattern("MMM d"))
}
@Composable internal fun Avatar(name:String,seed:Int,size:Int=48,missed:Boolean=false){
    val bg=when{missed->colors.errorContainer;seed%3==0->Color(0xFFE3F4BC);seed%3==1->Color(0xFFBAECE2);else->Color(0xFFD3E7F8)}
    val initials=if(name.startsWith("IT "))"IT" else name.trim().split(Regex("\\s+")).take(2).joinToString(""){it.take(1).uppercase()}
    Box(Modifier.size(size.dp).background(bg,CircleShape),contentAlignment=Alignment.Center){
        Text(initials,color=if(missed)colors.onErrorContainer else ink,fontSize=15.sp,fontWeight=FontWeight.Bold)
    }
}
@Composable private fun Section(label:String){
    Text(label,Modifier.padding(top=14.dp,bottom=6.dp),fontSize=13.sp,color=colors.primary,fontWeight=FontWeight.Bold)
}
@Composable internal fun Search(value:String,hint:String,change:(String)->Unit){
    TextField(value,change,Modifier.fillMaxWidth(),singleLine=true,shape=CircleShape,
        placeholder={Text(hint,fontSize=14.sp)},leadingIcon={Icon(Icons.Default.Search,null)},
        trailingIcon={if(value.isNotEmpty())IconButton({change("")}){Icon(Icons.Default.Close,"Clear search")}},
        colors=TextFieldDefaults.colors(focusedContainerColor=colors.surfaceVariant,unfocusedContainerColor=colors.surfaceVariant,
            focusedIndicatorColor=Color.Transparent,unfocusedIndicatorColor=Color.Transparent))
}
@Composable private fun Filters(options:List<String>,current:String,choose:(String)->Unit){
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
        options.forEach{label->
            val selected=label==current
            FilterChip(selected,{choose(label)},{Text(label,fontSize=13.sp)},shape=CircleShape,
                colors=FilterChipDefaults.filterChipColors(selectedContainerColor=lime,selectedLabelColor=ink))
        }
    }
}
@Composable private fun Empty(title:String,detail:String){
    Column(Modifier.fillMaxWidth().padding(vertical=34.dp,horizontal=8.dp),horizontalAlignment=Alignment.CenterHorizontally){
        Text(title,fontWeight=FontWeight.Bold,fontSize=18.sp)
        Spacer(Modifier.height(6.dp))
        Text(detail,color=colors.onSurfaceVariant,fontSize=14.sp,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
    }
}
@Composable fun Inbox(d:Desk,user:JSONObject,drafts:Map<Int,String>,open:(JSONObject)->Unit){
    var query by remember{mutableStateOf("")}
    var picking by remember{mutableStateOf(false)}
    BackHandler(picking||query.isNotEmpty()){picking=false;query=""}
    val matches=d.contacts.filter{p->
        val term=query.trim()
        p.getString("name").contains(term,true)||p.getString("extension").contains(term)||
            (!picking && d.inbox[p.getInt("id")]?.optString("body")?.contains(term,true)==true)
    }
    val (recent,others)=matches.partition{!picking && (d.inbox.containsKey(it.getInt("id"))||!drafts[it.getInt("id")].isNullOrBlank())}
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp)){
        Row(verticalAlignment=Alignment.CenterVertically){
            Box(Modifier.weight(1f)){Heading(if(picking)"New message" else "Messages")}
            FilledIconButton({picking=!picking;query=""},colors=IconButtonDefaults.filledIconButtonColors(containerColor=lime,contentColor=ink)){
                Icon(if(picking)Icons.Default.Close else Icons.Default.Edit,if(picking)"Cancel" else "New message")
            }
        }
        Spacer(Modifier.height(10.dp))
        Search(query,if(picking)"Find a contact" else "Search chats or contacts"){query=it}
        key(query,picking){
            LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(bottom=20.dp)){
                if(matches.isEmpty())item{Empty(if(query.isEmpty())"No contacts yet" else "No matches","Search by name or extension.")}
                fun LazyListScope.group(title:String,people:List<JSONObject>){
                    if(people.isEmpty())return
                    item{Section(title)}
                    items(people,key={it.getInt("id")}){p->
                        val id=p.getInt("id")
                        val name=p.getString("name")
                        val msg=if(picking)null else d.inbox[id]
                        val draft=drafts[id]?.takeIf{it.isNotBlank()&&!picking}
                        val summary=when{
                            draft!=null->"Draft: $draft"
                            msg!=null->(if(msg.getInt("senderId")==user.getInt("id"))"You: " else "")+msg.getString("body")
                            else->p.getString("role").replaceFirstChar{it.uppercase()}+"  ·  Ext. "+p.getString("extension")
                        }
                        Row(Modifier.fillMaxWidth().clickable(enabled=!d.busy){open(p)}.padding(vertical=13.dp),verticalAlignment=Alignment.CenterVertically){
                            Avatar(name,id)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)){
                                Row(verticalAlignment=Alignment.CenterVertically){
                                    Text(name,Modifier.weight(1f),maxLines=1,overflow=TextOverflow.Ellipsis,fontWeight=FontWeight.Bold)
                                    if(msg!=null)Caption(msg.getLong("createdAt").shortTime())
                                }
                                Spacer(Modifier.height(3.dp))
                                Text(summary.replace('\n',' '),maxLines=1,overflow=TextOverflow.Ellipsis,fontSize=14.sp,
                                    color=if(draft!=null)colors.primary else colors.onSurfaceVariant)
                            }
                        }
                        HorizontalDivider(Modifier.padding(start=60.dp),color=colors.outlineVariant)
                    }
                }
                group("Conversations",recent.sortedByDescending{d.inbox[it.getInt("id")]?.optLong("createdAt")?:0L})
                group("Contacts",others)
            }
        }
    }
}

@Composable fun Chat(d:Desk,user:JSONObject,peer:JSONObject,drafts:MutableMap<Int,String>,voice:Voice,
    back:()->Unit,call:(String)->Unit,task:(suspend ()->Unit)->Unit){
    val id=peer.getInt("id")
    val name=peer.getString("name")
    val ext=peer.getString("extension")
    val text=drafts[id].orEmpty()
    val state=rememberLazyListState()
    val messages=d.messages.asReversed()
    val mine=user.getInt("id")
    val latest=messages.firstOrNull()
    BackHandler{back()}
    LaunchedEffect(latest?.optInt("id")){
        if(state.firstVisibleItemIndex<2||latest?.optInt("senderId")==mine)state.scrollToItem(0)
    }
    Column(Modifier.fillMaxSize()){
        Row(Modifier.fillMaxWidth().padding(end=8.dp,top=4.dp,bottom=8.dp),verticalAlignment=Alignment.CenterVertically){
            IconButton(back){Icon(Icons.Default.ArrowBack,"Back to messages")}
            Avatar(name,id,40)
            Column(Modifier.weight(1f).padding(horizontal=10.dp)){
                Text(name,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis)
                Caption("Ext. $ext")
            }
                if(!BuildConfig.ONLINE_DESK)IconButton({call(ext)},enabled=voice.ready){Icon(Icons.Default.Call,"Call $ext")}
        }
        HorizontalDivider(color=colors.outlineVariant)
        Box(Modifier.weight(1f).fillMaxWidth()){
            if(messages.isEmpty()&&!d.loadingThread&&!d.liveError)Empty("Start a conversation","Send a message to $name.")
            if(d.loadingThread)CircularProgressIndicator(Modifier.align(Alignment.Center))
            LazyColumn(Modifier.fillMaxSize(),state=state,reverseLayout=true,contentPadding=PaddingValues(horizontal=14.dp,vertical=12.dp)){
                itemsIndexed(messages,key={_,m->m.getInt("id")}){index,m->
                    val own=m.getInt("senderId")==mine
                    val at=m.getLong("createdAt")
                    val older=messages.getOrNull(index+1)
                    val newDay=older==null||older.getLong("createdAt").day()!=at.day()
                    Column(Modifier.fillMaxWidth(),horizontalAlignment=if(own)Alignment.End else Alignment.Start){
                        if(newDay)Box(Modifier.align(Alignment.CenterHorizontally)){Section(at.day())}
                        val bg=if(own)Color(0xFF006159) else colors.surfaceVariant
                        val fg=if(own)Color.White else colors.onSurface
                        Column(Modifier.padding(vertical=3.dp).widthIn(max=280.dp)
                            .background(bg,RoundedCornerShape(20.dp,20.dp,if(own)5.dp else 20.dp,if(own)20.dp else 5.dp))
                            .padding(horizontal=14.dp,vertical=9.dp)){
                            Text(m.getString("body"),color=fg,fontSize=16.sp,lineHeight=22.sp)
                            Text(at.clock(),Modifier.align(Alignment.End).padding(top=3.dp),color=fg.copy(alpha=.8f),fontSize=11.sp)
                        }
                    }
                }
            }
            val scope=rememberCoroutineScope()
            if(state.firstVisibleItemIndex>2)SmallFloatingActionButton({scope.launch{state.animateScrollToItem(0)}},
                Modifier.align(Alignment.BottomEnd).padding(10.dp),containerColor=colors.primaryContainer){
                Icon(Icons.Default.KeyboardArrowDown,"Latest message")
            }
        }
        Row(Modifier.fillMaxWidth().padding(10.dp),verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.spacedBy(6.dp)){
            TextField(text,{if(it.length<=2000)drafts[id]=it},Modifier.weight(1f),maxLines=5,
                placeholder={Text("Message")},shape=RoundedCornerShape(26.dp),
                colors=TextFieldDefaults.colors(focusedContainerColor=colors.surfaceVariant,unfocusedContainerColor=colors.surfaceVariant,
                    focusedIndicatorColor=Color.Transparent,unfocusedIndicatorColor=Color.Transparent))
            FilledIconButton({
                val sent=text
                task{d.send(id,sent);if(drafts[id]==sent)drafts.remove(id)}
            },Modifier.size(54.dp),enabled=text.isNotBlank()&&!d.busy&&!d.loadingThread,
                colors=IconButtonDefaults.filledIconButtonColors(containerColor=lime,contentColor=ink)){
                Icon(Icons.Default.Send,"Send")
            }
        }
    }
}
@Composable fun Tickets(d:Desk,user:JSONObject,task:(suspend ()->Unit)->Unit){
    var filter by remember{mutableStateOf("All")}
    var expanded by remember{mutableStateOf<Int?>(null)}
    var creating by remember{mutableStateOf(false)}
    var title by remember{mutableStateOf("")}
    var details by remember{mutableStateOf("")}
    val student=user.getString("role")=="student"
    val matching=d.tickets.filter{filter=="All"||it.getString("status").equals(filter,true)}
    BackHandler(creating||expanded!=null){if(creating)creating=false else expanded=null}
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp)){
        Row(verticalAlignment=Alignment.CenterVertically){
            Box(Modifier.weight(1f)){Heading(if(creating)"New ticket" else "Tickets")}
            if(student)Button({creating=!creating},enabled=!d.busy,
                colors=ButtonDefaults.buttonColors(containerColor=lime,contentColor=ink),contentPadding=PaddingValues(horizontal=14.dp)){
                if(!creating)Icon(Icons.Default.Add,null,Modifier.size(18.dp))
                Text(if(creating)"Cancel" else "New ticket")
            }
        }
        if(creating){
            Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical=12.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
                OutlinedTextField(title,{if(it.length<=120)title=it},Modifier.fillMaxWidth(),singleLine=true,
                    label={Text("Subject")},shape=RoundedCornerShape(16.dp))
                OutlinedTextField(details,{if(it.length<=4000)details=it},Modifier.fillMaxWidth(),minLines=5,maxLines=10,
                    label={Text("Describe the problem")},shape=RoundedCornerShape(16.dp),
                    supportingText={Text("${details.length} / 4000")})
                Action("Submit ticket",!d.busy&&title.isNotBlank()&&details.isNotBlank()){
                    val subject=title;val body=details
                    task{d.submit(subject,body);title="";details="";filter="All";expanded=null;creating=false}
                }
            }
        }else{
            val active=d.tickets.count{it.optString("status")!="resolved"}
            Caption("$active active  ·  ${d.tickets.size-active} resolved")
            Filters(listOf("All","Open","Assigned","Resolved"),filter){filter=it;expanded=null}
            if(matching.isEmpty())Empty("No tickets here",if(student)"Use New ticket to ask IT for help." else "Try another status filter.")
            key(filter){
                LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(top=8.dp,bottom=18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    items(matching,key={it.getInt("id")}){t->
                        val id=t.getInt("id")
                        val status=t.getString("status")
                        val open=expanded==id
                        val fill=when(status){"open"->Color(0xFFFFE6AC);"assigned"->Color(0xFFD3E7F8);else->Color(0xFFBFEFDE)}
                        val shape=RoundedCornerShape(20.dp)
                        Column(Modifier.fillMaxWidth().clip(shape).background(colors.surface)
                            .border(1.dp,if(open)colors.primary else colors.outlineVariant,shape)
                            .clickable{expanded=if(open)null else id}.padding(16.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
                            Row(verticalAlignment=Alignment.CenterVertically){
                                Text("#$id",fontWeight=FontWeight.Bold,color=colors.primary,fontSize=14.sp)
                                Spacer(Modifier.weight(1f))
                                Text(status.replaceFirstChar{it.uppercase()},Modifier.background(fill,CircleShape).padding(horizontal=11.dp,vertical=4.dp),
                                    color=ink,fontSize=12.sp,fontWeight=FontWeight.Bold)
                            }
                            Text(t.getString("subject"),fontWeight=FontWeight.Bold,fontSize=18.sp,maxLines=if(open)Int.MAX_VALUE else 2,overflow=TextOverflow.Ellipsis)
                            Text(t.getString("description"),fontSize=14.sp,lineHeight=20.sp,color=colors.onSurfaceVariant,
                                maxLines=if(open)Int.MAX_VALUE else 2,overflow=TextOverflow.Ellipsis)
                            if(!student)Caption("From "+t.optString("studentName"))
                            if(!t.isNull("agentName"))Caption("Assigned to "+t.getString("agentName"))
                            Row(verticalAlignment=Alignment.CenterVertically){
                                val at=t.getLong("updatedAt")
                                Text("Updated "+at.day()+" · "+at.clock(),Modifier.weight(1f),color=colors.onSurfaceVariant,fontSize=12.sp)
                                Icon(if(open)Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,if(open)"Collapse ticket" else "Expand ticket")
                            }
                            if(open){
                                if(student&&status=="resolved")Action("Reopen ticket",!d.busy){task{d.reopen(id);filter="All"}}
                                if(user.getString("role")=="agent"&&(status=="open"||status=="assigned"&&t.optInt("agentId")==user.getInt("id"))){
                                    Action(if(status=="open")"Claim" else "Resolve",!d.busy){task{d.update(id,status=="assigned");filter="All"}}
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable fun History(d:Desk,user:JSONObject,v:Voice,call:(String)->Unit){
    var filter by remember{mutableStateOf("All")}
    var query by remember{mutableStateOf("")}
    val me=user.getString("extension")
    val names=remember(d.contacts){d.contacts.associate{it.getString("extension") to it.getString("name")}+
        mapOf("6000" to "IT Help Desk","6001" to "Echo test")}
    val groups=remember(d.calls,filter,query,names,me){
        d.calls.filter{c->
            val from=c.getString("caller");val to=c.getString("callee")
            val term=query.trim()
            val match=listOf(from,to).any{it.contains(term)||names[it]?.contains(term,true)==true}
            match && when(filter){
                "Incoming"->to==me
                "Outgoing"->from==me
                "Missed"->c.getString("outcome")=="missed" && (to==me||user.getString("role")=="admin")
                else->true
            }
        }.sortedByDescending{it.getLong("startedAt")}.groupBy{it.getLong("startedAt").day()}
    }
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp)){
        Heading("Call history")
        Spacer(Modifier.height(8.dp))
        Search(query,"Search name or extension"){query=it}
        Filters(listOf("All","Missed","Incoming","Outgoing"),filter){filter=it}
        if(groups.isEmpty())Empty(if(d.calls.isEmpty())"No calls yet" else "No matches",
            if(d.calls.isEmpty())"Completed calls will appear here." else "Choose another filter or search term.")
        key(filter,query){
            LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(bottom=16.dp)){
                groups.forEach{(day,rows)->
                    item{Section(day)}
                    items(rows,key={it.getLong("id")}){c->
                        val from=c.getString("caller");val to=c.getString("callee")
                        val outgoing=from==me
                        val personal=outgoing||to==me
                        val other=if(outgoing)to else from
                        val name=names[other]?:other
                        val outcome=c.getString("outcome")
                        val missed=outcome=="missed"&&!outgoing
                        val seconds=c.optInt("durationSec")
                        val duration=if(seconds<60)"${seconds}s" else "${seconds/60}m ${seconds%60}s"
                        val direction=when{!personal->"Network";outgoing->"Outgoing";else->"Incoming"}
                        val detail=when(outcome){"answered"->"$direction · $duration";"missed"->if(outgoing)"No answer" else "Missed"
                            else->direction+" · "+outcome.replaceFirstChar{it.uppercase()}}
                        Row(Modifier.fillMaxWidth().padding(vertical=11.dp),verticalAlignment=Alignment.CenterVertically){
                            Avatar(name,other.toIntOrNull()?:0,42,missed)
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)){
                                Text(if(personal)name else "$from → $to",fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis)
                                if(personal&&name!=other)Caption("Ext. $other")
                                Text((if(!personal)"" else if(outgoing)"↗  " else "↙  ")+detail,
                                    fontSize=13.sp,color=if(missed)colors.error else colors.onSurfaceVariant)
                            }
                            Caption(c.getLong("startedAt").clock())
                            if(personal&&other!=me)IconButton({call(other)},enabled=v.ready&&other.matches(Regex("[0-9]{4}"))){
                                Icon(Icons.Default.Call,"Call $other",tint=if(v.ready)colors.primary else colors.outline)
                            }
                        }
                        HorizontalDivider(Modifier.padding(start=52.dp),color=colors.outlineVariant)
                    }
                }
            }
        }
    }
}
