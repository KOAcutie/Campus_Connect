package edu.campus.connect

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.*

@Composable
fun Access(d:Desk,task:(suspend ()->Unit)->Unit){
    var signup by remember{mutableStateOf(false)}
    var name by remember{mutableStateOf("")}
    var email by remember{mutableStateOf("")}
    var password by remember{mutableStateOf("")}
    var confirm by remember{mutableStateOf("")}
    var show by remember{mutableStateOf(false)}
    var attempted by remember{mutableStateOf(false)}
    val focus=LocalFocusManager.current
    val c=MaterialTheme.colorScheme
    val scroll=rememberScrollState()
    val validEmail=android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()
    fun switchMode(){
        if(d.busy)return
        focus.clearFocus()
        signup=!signup
        password="";confirm="";show=false;attempted=false;d.error=""
    }
    BackHandler(signup){switchMode()}
    LaunchedEffect(signup){scroll.scrollTo(0)}
    fun submit(){
        if(d.busy)return
        attempted=true
        if(!validEmail||password.isBlank()||signup&&(name.isBlank()||password.length<12||password!=confirm))return
        focus.clearFocus()
        show=false
        val fullName=if(signup)name.trim() else null
        val login=email.trim()
        val secret=password
        task{d.login(login,secret,fullName)}
    }
    Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(horizontal=24.dp,vertical=16.dp),
        verticalArrangement=Arrangement.spacedBy(12.dp)){
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
            Box(Modifier.size(48.dp).background(Color(0xFF004C48),RoundedCornerShape(16.dp)),contentAlignment=Alignment.Center){
                Image(painterResource(R.drawable.signal_mark),null,Modifier.fillMaxSize())
            }
            Text("CampusConnect",fontWeight=FontWeight.Bold,fontSize=21.sp,letterSpacing=(-.6).sp)
        }
        Spacer(Modifier.height(if(signup)2.dp else 18.dp))
        Text(if(signup)"Student sign-up" else if(BuildConfig.ONLINE_DESK)"Online help desk" else "Welcome back",fontSize=36.sp,lineHeight=40.sp,
            fontFamily=FontFamily.Serif,fontWeight=FontWeight.Bold,letterSpacing=(-1).sp)
        Text(if(BuildConfig.ONLINE_DESK)"Use your online account for messages and tickets. USB lab accounts are separate."
            else if(signup)"Create your account to get a campus extension." else "Sign in to call IT, send messages and track your tickets.",
            color=c.onSurfaceVariant,fontSize=15.sp,lineHeight=21.sp)
        val shape=RoundedCornerShape(16.dp)
        if(signup){
            OutlinedTextField(name,{if(it.length<=80)name=it},Modifier.fillMaxWidth(),enabled=!d.busy,
                label={Text("Full name")},singleLine=true,shape=shape,isError=attempted&&name.isBlank(),
                leadingIcon={Icon(Icons.Default.Person,null)},
                keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Words,imeAction=ImeAction.Next))
        }
        OutlinedTextField(email,{if(it.length<=254)email=it},Modifier.fillMaxWidth(),enabled=!d.busy,
            label={Text("Email address")},singleLine=true,shape=shape,isError=attempted&&!validEmail,
            leadingIcon={Icon(Icons.Default.Email,null)},
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,imeAction=ImeAction.Next))
        OutlinedTextField(password,{if(it.length<=128)password=it},Modifier.fillMaxWidth(),enabled=!d.busy,
            label={Text("Password")},singleLine=true,shape=shape,
            isError=attempted&&(password.isBlank()||signup&&password.length<12),
            leadingIcon={Icon(Icons.Default.Lock,null)},
            trailingIcon={TextButton({show=!show}){Text(if(show)"Hide" else "Show")}},
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password,imeAction=if(signup)ImeAction.Next else ImeAction.Done),
            keyboardActions=KeyboardActions(onDone={submit()}),
            visualTransformation=if(show)VisualTransformation.None else PasswordVisualTransformation())
        if(signup){
            Caption("Use 12 to 128 characters.")
            OutlinedTextField(confirm,{if(it.length<=128)confirm=it},Modifier.fillMaxWidth(),enabled=!d.busy,
                label={Text("Confirm password")},singleLine=true,shape=shape,isError=attempted&&password!=confirm,
                leadingIcon={Icon(Icons.Default.Lock,null)},
                keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password,imeAction=ImeAction.Done),
                keyboardActions=KeyboardActions(onDone={submit()}),
                visualTransformation=PasswordVisualTransformation())
        }
        val hint=when{
            !attempted->""
            signup&&name.isBlank()->"Enter your full name."
            !validEmail->"Enter a valid email address."
            password.isBlank()->"Enter your password."
            signup&&password.length<12->"Use at least 12 characters."
            signup&&confirm!=password->"The passwords do not match."
            else->""
        }
        if(hint.isNotEmpty()||d.error.isNotEmpty())Text(hint.ifEmpty{d.error},color=c.error,fontSize=14.sp)
        Button({submit()},Modifier.fillMaxWidth().heightIn(min=56.dp),enabled=!d.busy,
            colors=ButtonDefaults.buttonColors(containerColor=lime,contentColor=ink)){
            if(d.busy)CircularProgressIndicator(Modifier.size(20.dp),strokeWidth=2.dp)
            else{
                Text(if(signup)"Create student account" else "Sign in",fontWeight=FontWeight.Bold,fontSize=16.sp)
                Spacer(Modifier.width(10.dp))
                Icon(Icons.Default.ArrowForward,null,Modifier.size(19.dp))
            }
        }
        TextButton({switchMode()},Modifier.align(Alignment.CenterHorizontally),enabled=!d.busy){
            Text(if(signup)"Already registered? Sign in" else "New student? Create account")
        }
    }
}
