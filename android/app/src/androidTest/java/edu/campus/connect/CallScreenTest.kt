package edu.campus.connect

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject
import kotlinx.coroutines.*

/** Exercises the actual phone UI without connecting to SIP or using any credentials. */
class CallScreenTest : Instrumentation() {
    private var lab=false
    private var workflow=false
    private var agentSession=false
    private var onlineDemo=false
    override fun onCreate(arguments: Bundle?) {
        super.onCreate(arguments)
        lab=arguments?.getString("lab")=="1"
        workflow=arguments?.getString("workflow")=="1"
        agentSession=arguments?.getString("agentSession")=="1"
        onlineDemo=arguments?.getString("onlineDemo")=="1"
        start()
    }

    private fun find(text: String): AccessibilityNodeInfo {
        fun visit(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
            if (node.text?.toString()?.trim() == text || node.contentDescription?.toString()?.trim()==text) return node
            for (i in 0 until node.childCount) {
                val match = node.getChild(i)?.let { visit(it) }
                if (match != null) return match
            }
            return null
        }
        repeat(80) {
            if(android.os.Build.VERSION.SDK_INT>=33)uiAutomation.clearCache()
            val node = uiAutomation.rootInActiveWindow?.takeIf { it.packageName == targetContext.packageName }?.let { visit(it) }
            if (node != null) return node
            Thread.sleep(100)
        }
        error("Missing control: $text")
    }

    private fun click(text: String) {
        var node = find(text)
        while (!node.isClickable) node = checkNotNull(node.parent)
        check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
        Thread.sleep(200)
        waitForIdleSync()
    }

    override fun onStart() {
        val result = Bundle()
        try {
            if(agentSession){
                check(targetContext.packageName=="edu.campus.connect.uitest")
                val file=targetContext.filesDir.resolve("agent-session")
                val token=file.readText().trim()
                file.delete()
                check(token.matches(Regex("[a-f0-9]{64}")))
                SessionStore(targetContext).save(token)
                // Wait for the asynchronous preferences write before instrumentation exits.
                check(targetContext.getSharedPreferences("campus",0).edit().putBoolean("testOnly",true).commit())
                check(SessionStore(targetContext).load()==token)
                result.putString("result","PASS: isolated session saved")
                finish(Activity.RESULT_OK,result)
                return
            }
            val activity = startActivitySync(Intent(targetContext, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
            if(onlineDemo){
                check(BuildConfig.ONLINE_DESK && targetContext.packageName=="edu.campus.connect.online")
                val file=targetContext.filesDir.resolve("online-demo.json")
                val input=try{JSONObject(file.readText())}finally{file.delete()}
                val student=(activity.application as CampusApplication).desk
                val email="demo.student@campus.test"
                val subject="Demo: Android dashboard sync"
                runBlocking(Dispatchers.Main){
                    if(SessionStore(targetContext).load()!=null)student.restore()
                    else {
                        val password=input.getString("password")
                        try{student.login(email,password)}
                        catch(e:IllegalArgumentException){
                            if(e.message!="Invalid credentials")throw e
                            student.login(email,password,"Demo Student")
                        }
                    }
                    check(student.user?.getString("email")==email)
                    if(student.tickets.none{it.optString("subject")==subject})
                        student.submit(subject,"Sample support request created by CampusConnect Online on Android.")
                    check(student.tickets.count{it.optString("subject")==subject}==1)
                    check(!student.recovering)
                }
                check(targetContext.getSharedPreferences("campus",0).edit().putBoolean("demoChecked",true).commit())
                result.putString("result","PASS: Online student and ticket")
                finish(Activity.RESULT_OK,result)
                return
            }
            if(workflow){
                verifyWorkflow(activity)
                result.putString("result","PASS: Android live chat, ticket assignment, resolution and reopening")
                finish(Activity.RESULT_OK,result)
                return
            }
            if(lab){
                verifyLab(activity)
                result.putString("result","PASS: student access, automatic SIP, saved session and logout")
                finish(Activity.RESULT_OK,result)
                return
            }
            find("Sign in")
            click("New student? Create account")
            find("Confirm password")
            click("Create student account")
            find("Enter your full name.")
            click("Already registered? Sign in")
            find("Sign in")
            lateinit var voice: Voice
            runOnMainSync {
                fun field(name:String) = MainActivity::class.java.getDeclaredField(name)
                    .apply { isAccessible=true }.get(activity)
                voice = (field("voice\$delegate") as Lazy<*>).value as Voice
                val desk = field("desk") as Desk
                val setter = Desk::class.java.getDeclaredMethod("setUser", JSONObject::class.java)
                setter.isAccessible = true
                setter.invoke(desk, data("extension" to "1001","name" to "Tester",
                    "email" to "local@example.test","role" to "student","id" to 1))
                voice.ready = true
                voice.status = "Available"
            }
            repeat(3) {
                find("Voice desk")
                click("Dial extension")
                find("Enter 4 digits")
                for(digit in "2001") click(digit.toString())
                find("2001")
                runOnMainSync { voice.peer="2001"; voice.phase="Connecting…" }
                find("End call")
                runOnMainSync { voice.phase="Connected" }
                find("Connected")
                click("Mute")
                click("Unmute")
                find("Speaker")
                runOnMainSync { voice.peer="" }
                find("Voice desk")
                runOnMainSync { voice.peer="2001"; voice.incoming=true; voice.phase="Incoming call" }
                find("Answer")
                find("Decline")
                runOnMainSync { voice.incoming=false; voice.phase="Connected" }
                find("End call")
                runOnMainSync { voice.peer="" }
                find("Voice desk")
            }
            result.putString("result","PASS: account screens, validation and six call UI cycles")
            finish(Activity.RESULT_OK,result)
        } catch(e: Throwable) {
            result.putString("error",e.stackTraceToString().take(1500))
            finish(Activity.RESULT_CANCELED,result)
        }
    }

    // Only run against a disposable API with no SIP server or real recipients.
    private fun verifyWorkflow(activity:MainActivity){
        val file=targetContext.filesDir.resolve("workflow-test.json")
        val input=JSONObject(file.readText())
        file.delete()
        val store=SessionStore(targetContext)
        check(store.load()==null)
        val student=MainActivity::class.java.getDeclaredField("desk").apply{isAccessible=true}.get(activity) as Desk
        val agent=Desk(store,Voice(targetContext))
        find("Sign in")
        runBlocking(Dispatchers.Main){
            try {
                val password=input.getString("password")
                student.login("test-student@campus.test",password)
                agent.login("test-agent@campus.test",password)
                val registered=Desk(store,Voice(targetContext))
                registered.login("signup@campus.test",password,"Registration test")
                check(registered.user!!.getString("role")=="student")
                check(registered.user!!.getString("extension")=="1002")
                registered.logout()
                sendStatus(0,Bundle().apply{putString("result","PASS: student registration and logout")})
                val testAlerts=targetContext.packageName=="edu.campus.connect.uitest" &&
                    targetContext.getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled()
                val alerts=(targetContext.applicationContext as CampusApplication).voice.alerts
                val studentId=student.user!!.getInt("id")
                if(testAlerts){
                    alerts.subscribe(studentId,"messages",true)
                    alerts.subscribe(studentId,"tickets",true)
                    student.pollUpdates()
                }
                val peer=agent.user!!.getInt("id")
                val listener=launch { student.listen(1,peer) }
                delay(600)
                agent.send(student.user!!.getInt("id"),"Lab reply")
                withTimeout(8000){while(student.messages.isEmpty())delay(100)}
                check(student.messages.single().getString("body")=="Lab reply")
                listener.cancelAndJoin()
                student.submit("Test ticket","Isolated Android regression")
                val id=student.tickets.single().getInt("id")
                agent.update(id,false)
                val tickets=launch { student.listen(2,null) }
                withTimeout(8000){while(student.tickets.single().getString("status")!="assigned")delay(100)}
                agent.update(id,true)
                withTimeout(8000){while(student.tickets.single().getString("status")!="resolved")delay(100)}
                tickets.cancelAndJoin()
                student.reopen(id)
                check(student.tickets.single().getString("status")=="open")
                if(testAlerts){
                    student.pollUpdates()
                    val manager=targetContext.getSystemService(android.app.NotificationManager::class.java)
                    withTimeout(5000){while(!manager.activeNotifications.map{it.id}.containsAll(listOf(103,104)))delay(100)}
                    alerts.clearUpdates()
                    alerts.subscribe(studentId,"messages",false)
                    alerts.subscribe(studentId,"tickets",false)
                    sendStatus(0,Bundle().apply{putString("result","PASS: message and ticket notifications")})
                }
            }finally{
                store.clear()
            }
        }
    }

    private fun verifyLab(activity:MainActivity) {
        val file=targetContext.filesDir.resolve("lab-test.json")
        val input=JSONObject(file.readText())
        file.delete()
        val store=SessionStore(targetContext)
        check(store.load()==null){"Run only on a signed-out lab device"}
        val desk=MainActivity::class.java.getDeclaredField("desk").apply{isAccessible=true}.get(activity) as Desk
        find("Sign in")
        runBlocking {
            withContext(Dispatchers.Main){
                desk.login(input.getString("email"),input.getString("password"),
                    if(input.getBoolean("create")) "Lab Student" else null)
            }
            find("Available")
            check(store.load()!=null)
            check(desk.user?.getString("role")=="student")
            runOnMainSync { activity.finish() }
            waitForIdleSync()
            val reopened=startActivitySync(Intent(targetContext,MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
            find("Available")
            val restored=MainActivity::class.java.getDeclaredField("desk").apply{isAccessible=true}.get(reopened) as Desk
            check(restored.user?.getString("email")==input.getString("email"))
            withContext(Dispatchers.Main){
                while(restored.busy)delay(100)
                restored.logout()
            }
            find("Sign in")
            check(store.load()==null)
        }
    }
}
