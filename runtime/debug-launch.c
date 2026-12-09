#include <stdio.h>
#include <unistd.h>
#ifdef __linux__
#include <sys/prctl.h>
#endif

/* The IDE starts both the debuggee and lldb-dap, then lldb-dap attaches to the debuggee's PID.
   Linux: Ubuntu's Yama policy only lets a parent trace its children, so designate the IDE and its
   debugger children as permitted tracers. macOS: attaching is governed by the debugger's entitlement,
   so the launcher only keeps the PID and the pipes of the program. */
int main(int argc, char **argv) {
    if (argc < 2) return 2;
#ifdef __linux__
    if (prctl(PR_SET_PTRACER, (unsigned long)getppid(), 0UL, 0UL, 0UL) == -1) {
        perror("PR_SET_PTRACER");
        return 1;
    }
#endif
    execv(argv[1], argv + 1);
    perror("execv");
    return 1;
}
