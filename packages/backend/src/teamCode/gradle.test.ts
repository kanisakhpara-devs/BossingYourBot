import { expect, it } from 'vitest';
import { librariesIn, needsOf, repositoriesIn } from './gradle.js';

const build = `
repositories {
    mavenCentral()
    maven { url 'https://repo.dairy.foundation/releases/'}
    maven { url = "https://mymaven.bylazar.com/releases" }
    maven { url = uri("https://maven.example.org/a") }
}
def pedro = "3.0.2"
dependencies {
    implementation 'org.firstinspires.ftc:RobotCore:12.0.0'
    implementation 'org.firstinspires.ftc:Blocks:12.0.0'
    implementation "com.pedropathing:revhub:$pedro"
    implementation("com.acmerobotics.dashboard:dashboard:0.4.16") {
        exclude group: 'org.firstinspires.ftc'
    }
    // implementation 'com.old:thing:1.0'
    /* implementation 'com.older:thing:1.0' */
    implementation 'androidx.appcompat:appcompat:1.2.0'
    implementation project(':FtcRobotController')
}`;

it('finds the libraries of a project, and not Android or what is switched off', () => {
  expect(librariesIn(build).map((l) => `${l.group}:${l.name}:${l.version}`)).toEqual([
    'org.firstinspires.ftc:RobotCore:12.0.0',
    'com.pedropathing:revhub:3.0.2',
    'com.acmerobotics.dashboard:dashboard:0.4.16',
  ]);
});

it('finds where they come from', () => {
  expect(repositoriesIn(build)).toEqual([
    'https://repo.dairy.foundation/releases',
    'https://mymaven.bylazar.com/releases',
    'https://maven.example.org/a',
  ]);
});

it('reads what a library needs from its POM', () => {
  const pom = `<project><version>3.0.2</version><properties><k>2.3.21</k></properties>
    <dependencyManagement><dependencies><dependency><groupId>no</groupId><artifactId>no</artifactId><version>1</version></dependency></dependencies></dependencyManagement>
    <dependencies>
    <dependency><groupId>com.pedropathing</groupId><artifactId>core</artifactId><version>\${project.version}</version><scope>compile</scope></dependency>
    <dependency><groupId>org.jetbrains.kotlin</groupId><artifactId>kotlin-stdlib</artifactId><version>\${k}</version></dependency>
    <dependency><groupId>junit</groupId><artifactId>junit</artifactId><version>4</version><scope>test</scope></dependency>
    <dependency><groupId>androidx.core</groupId><artifactId>core</artifactId><version>1</version></dependency>
    </dependencies>
    <build><plugins><plugin><dependencies><dependency><groupId>tool</groupId><artifactId>tool</artifactId><version>1</version></dependency></dependencies></plugin></plugins></build></project>`;
  expect(needsOf(pom)).toEqual([
    { group: 'com.pedropathing', name: 'core', version: '3.0.2' },
    { group: 'org.jetbrains.kotlin', name: 'kotlin-stdlib', version: '2.3.21' },
  ]);
});
